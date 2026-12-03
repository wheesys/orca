import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type {
  ArchitectureReviewFileArea,
  ArchitectureReviewScope,
  ArchitectureReviewSnapshot
} from '../../shared/architecture-review/architecture-review-types'
import { collectBranchCompareArchitectureSnapshot } from './architecture-review-branch-snapshot'
import { collectGlobalArchitectureReviewSnapshot } from './architecture-review-global-snapshot'
import {
  MAX_DIFF_PATCH_CHARS,
  MAX_DIFF_PER_FILE_CHARS,
  computeSnapshotFingerprint,
  finalizeSnapshotDiffPatch,
  isSafeBranchRefInput,
  parseDiffNameStatusEntries,
  parseNumstat,
  runGitSafe
} from './architecture-review-git-diff'
import type { LocalGitOptions } from './architecture-review-git-ref-scan'
import { collectImpactEdgesAndRefs } from './architecture-review-impact-scan'
import {
  isNonArchitecturalDiffFile,
  isSkippableForImpact,
  normalizeSnapshotRelPath
} from './architecture-review-path-filters'

const MAX_UNTRACKED_FILE_BYTES = 16 * 1024

async function resolveCompareBaseRef(
  cwd: string,
  gitOptions: LocalGitOptions,
  requestedBaseRef?: string,
  signal?: AbortSignal
): Promise<string> {
  const requested = requestedBaseRef?.trim()
  if (requested && isSafeBranchRefInput(requested)) {
    const verified = await runGitSafe(cwd, gitOptions, ['rev-parse', '--verify', requested], signal)
    if (verified !== null) {
      return requested
    }
  }
  const headCheck = await runGitSafe(cwd, gitOptions, ['rev-parse', '--verify', 'HEAD'], signal)
  if (headCheck === null) {
    return 'HEAD'
  }
  for (const candidate of ['origin/main', 'origin/master', 'main', 'master']) {
    const mergeBase = await runGitSafe(cwd, gitOptions, ['merge-base', 'HEAD', candidate], signal)
    if (mergeBase?.trim()) {
      return candidate
    }
  }
  return 'HEAD'
}

function parsePorcelainStatusZ(output: string): {
  staged: Set<string>
  unstaged: Set<string>
  untracked: string[]
} {
  const staged = new Set<string>()
  const unstaged = new Set<string>()
  const untracked: string[] = []
  const records = output.split('\0')
  for (let i = 0; i < records.length; i += 1) {
    const entry = records[i]
    if (!entry || entry.length < 4) {
      continue
    }
    const x = entry[0]
    const y = entry[1]
    const filePath = normalizeSnapshotRelPath(entry.slice(3))
    if (x === '?' && y === '?') {
      untracked.push(filePath)
      continue
    }
    if (x !== ' ') {
      staged.add(filePath)
    }
    if (y !== ' ') {
      unstaged.add(filePath)
    }
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      i += 1
    }
  }
  return { staged, unstaged, untracked }
}

export async function collectLocalArchitectureReviewSnapshot(input: {
  worktreePath: string
  scope?: ArchitectureReviewScope
  baseRef?: string
  targetRef?: string
  gitOptions: LocalGitOptions
  signal?: AbortSignal
}): Promise<ArchitectureReviewSnapshot> {
  const { worktreePath, gitOptions, signal } = input
  if (input.scope === 'global') {
    return collectGlobalArchitectureReviewSnapshot({ worktreePath, gitOptions, signal })
  }
  const requestedTarget = input.targetRef?.trim()
  if (requestedTarget) {
    const baseRef = await resolveCompareBaseRef(worktreePath, gitOptions, input.baseRef, signal)
    return collectBranchCompareArchitectureSnapshot({
      worktreePath,
      baseRef,
      targetRef: requestedTarget,
      gitOptions,
      signal
    })
  }

  const branchRaw = await runGitSafe(
    worktreePath,
    gitOptions,
    ['rev-parse', '--abbrev-ref', 'HEAD'],
    signal
  )
  const branch = branchRaw?.trim() && branchRaw.trim() !== 'HEAD' ? branchRaw.trim() : null
  const baseRef = await resolveCompareBaseRef(worktreePath, gitOptions, input.baseRef, signal)

  const [statusRaw, nameStatusRaw, numstatRaw, diffRaw] = await Promise.all([
    runGitSafe(worktreePath, gitOptions, ['status', '--porcelain=v1', '-z', '-uall'], signal),
    runGitSafe(worktreePath, gitOptions, ['diff', '--name-status', baseRef], signal),
    runGitSafe(worktreePath, gitOptions, ['diff', '--numstat', baseRef], signal),
    runGitSafe(worktreePath, gitOptions, ['diff', '--unified=3', baseRef], signal)
  ])

  const statusInfo = parsePorcelainStatusZ(statusRaw ?? '')
  const numstats = parseNumstat(numstatRaw)
  const resolveArea = (relPath: string): ArchitectureReviewFileArea => {
    if (statusInfo.unstaged.has(relPath)) {
      return 'unstaged'
    }
    if (statusInfo.staged.has(relPath)) {
      return 'staged'
    }
    return 'branch'
  }
  const changesByPath = parseDiffNameStatusEntries(nameStatusRaw, numstats, resolveArea)

  const untrackedDiffChunks: string[] = []
  for (const relPath of statusInfo.untracked) {
    if (changesByPath.has(relPath)) {
      continue
    }
    let additions = 0
    if (!isSkippableForImpact(relPath) && !isNonArchitecturalDiffFile(relPath)) {
      try {
        const absPath = path.join(worktreePath, relPath)
        const info = await stat(absPath)
        if (info.isFile() && info.size <= MAX_UNTRACKED_FILE_BYTES) {
          const content = await readFile(absPath, 'utf8')
          const lines = content.split(/\r?\n/)
          additions = lines.length
          const chunk = `diff --git a/${relPath} b/${relPath}\nnew file mode 100644\n--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}`
          untrackedDiffChunks.push(
            chunk.length > MAX_DIFF_PER_FILE_CHARS
              ? `${chunk.slice(0, MAX_DIFF_PER_FILE_CHARS)}\n... (file diff truncated)`
              : chunk
          )
        }
      } catch {
        // Ignore unreadable untracked files.
      }
    }
    changesByPath.set(relPath, {
      path: relPath,
      status: 'added',
      area: 'untracked',
      additions,
      deletions: 0
    })
  }

  const changedFiles = Array.from(changesByPath.values()).sort((a, b) =>
    a.path.localeCompare(b.path)
  )
  const { diffPatch, truncatedDiff, combinedLength, fingerprintHead } = finalizeSnapshotDiffPatch(
    diffRaw ?? '',
    untrackedDiffChunks
  )

  const { upstreamEdges, downstreamRefs } = await collectImpactEdgesAndRefs({
    worktreePath,
    changedFiles,
    wslDistro: gitOptions.wslDistro,
    signal
  })

  const fingerprint = computeSnapshotFingerprint([
    baseRef,
    JSON.stringify(changedFiles),
    fingerprintHead,
    String(combinedLength)
  ])

  return {
    scope: 'workspace',
    worktreePath,
    branch,
    baseRef,
    fingerprint,
    collectedAt: new Date().toISOString(),
    changedFiles,
    upstreamEdges,
    downstreamRefs,
    truncatedDiff,
    diffBudgetChars: MAX_DIFF_PATCH_CHARS,
    diffPatch
  }
}
