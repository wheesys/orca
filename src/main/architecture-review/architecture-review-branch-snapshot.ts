import type {
  ArchitectureReviewBranchComparison,
  ArchitectureReviewSnapshot,
  ArchitectureReviewSnapshotErrorCode
} from '../../shared/architecture-review/architecture-review-types'
import {
  MAX_DIFF_PATCH_CHARS,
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
  listLocalWorktreesByBranchRef,
  resolveBranchComparisonTreeOid
} from './architecture-review-worktree-tree'

export class ArchitectureReviewSnapshotError extends Error {
  readonly code: ArchitectureReviewSnapshotErrorCode
  readonly params?: Record<string, string>

  constructor(
    code: ArchitectureReviewSnapshotErrorCode,
    message: string,
    params?: Record<string, string>
  ) {
    super(message)
    this.code = code
    this.params = params
  }
}

function parseCommitSummaryLines(raw: string | null): string[] {
  if (!raw) {
    return []
  }
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function parseLeftRightCounts(raw: string | null): { behindCount: number; aheadCount: number } {
  const parts = (raw ?? '').trim().split(/\s+/)
  if (parts.length < 2) {
    return { behindCount: 0, aheadCount: 0 }
  }
  const behind = Number.parseInt(parts[0], 10)
  const ahead = Number.parseInt(parts[1], 10)
  return {
    behindCount: Number.isFinite(behind) ? behind : 0,
    aheadCount: Number.isFinite(ahead) ? ahead : 0
  }
}

async function resolveVerifiedCommitOid(
  worktreePath: string,
  gitOptions: LocalGitOptions,
  ref: string,
  signal?: AbortSignal
): Promise<string> {
  if (!ref || !isSafeBranchRefInput(ref)) {
    throw new ArchitectureReviewSnapshotError(
      'invalid_ref',
      `Invalid Git branch reference: ${ref || '(empty)'}`,
      { ref: ref || '(empty)' }
    )
  }
  const oid = await runGitSafe(
    worktreePath,
    gitOptions,
    ['rev-parse', '--verify', `${ref}^{commit}`],
    signal
  )
  const trimmed = oid?.trim()
  if (!trimmed) {
    throw new ArchitectureReviewSnapshotError(
      'ref_not_found',
      `Git branch or commit not found: ${ref}`,
      { ref }
    )
  }
  return trimmed
}

export async function collectBranchCompareArchitectureSnapshot(input: {
  worktreePath: string
  baseRef: string
  targetRef: string
  gitOptions: LocalGitOptions
  signal?: AbortSignal
}): Promise<ArchitectureReviewSnapshot> {
  const { worktreePath, gitOptions, signal } = input
  const baseRef = input.baseRef.trim()
  const targetRef = input.targetRef.trim()

  const [baseCommitOid, headCommitOid, worktreesByBranch] = await Promise.all([
    resolveVerifiedCommitOid(worktreePath, gitOptions, baseRef, signal),
    resolveVerifiedCommitOid(worktreePath, gitOptions, targetRef, signal),
    listLocalWorktreesByBranchRef(worktreePath, gitOptions, signal)
  ])

  const [
    baseTreeState,
    targetTreeState,
    mergeBaseRaw,
    countsRaw,
    targetCommitsRaw,
    baseCommitsRaw
  ] = await Promise.all([
    resolveBranchComparisonTreeOid({
      worktreePath,
      ref: baseRef,
      commitOid: baseCommitOid,
      worktreesByBranch,
      gitOptions,
      signal
    }),
    resolveBranchComparisonTreeOid({
      worktreePath,
      ref: targetRef,
      commitOid: headCommitOid,
      worktreesByBranch,
      gitOptions,
      signal
    }),
    runGitSafe(worktreePath, gitOptions, ['merge-base', baseCommitOid, headCommitOid], signal),
    runGitSafe(
      worktreePath,
      gitOptions,
      ['rev-list', '--left-right', '--count', `${baseRef}...${targetRef}`],
      signal
    ),
    runGitSafe(
      worktreePath,
      gitOptions,
      ['log', '--format=%h %s', '-n', '15', `${baseRef}..${targetRef}`],
      signal
    ),
    runGitSafe(
      worktreePath,
      gitOptions,
      ['log', '--format=%h %s', '-n', '15', `${targetRef}..${baseRef}`],
      signal
    )
  ])

  const baseOid = baseTreeState.treeOid
  const headOid = targetTreeState.treeOid
  const [nameStatusRaw, numstatRaw, diffRaw] = await Promise.all([
    runGitSafe(worktreePath, gitOptions, ['diff', '--name-status', baseOid, headOid], signal),
    runGitSafe(worktreePath, gitOptions, ['diff', '--numstat', baseOid, headOid], signal),
    runGitSafe(worktreePath, gitOptions, ['diff', '--unified=3', baseOid, headOid], signal)
  ])

  const { behindCount, aheadCount } = parseLeftRightCounts(countsRaw)
  const branchComparison: ArchitectureReviewBranchComparison = {
    baseRef,
    targetRef,
    baseOid,
    headOid,
    mergeBase: mergeBaseRaw?.trim() || null,
    aheadCount,
    behindCount,
    targetOnlyCommits: parseCommitSummaryLines(targetCommitsRaw),
    baseOnlyCommits: parseCommitSummaryLines(baseCommitsRaw),
    ...(baseTreeState.includesUncommitted ? { baseIncludesUncommitted: true } : {}),
    ...(targetTreeState.includesUncommitted ? { targetIncludesUncommitted: true } : {})
  }

  const numstats = parseNumstat(numstatRaw)
  const changesByPath = parseDiffNameStatusEntries(nameStatusRaw, numstats, () => 'branch')
  const changedFiles = Array.from(changesByPath.values()).sort((a, b) =>
    a.path.localeCompare(b.path)
  )

  const { diffPatch, truncatedDiff, combinedLength, fingerprintHead } = finalizeSnapshotDiffPatch(
    diffRaw ?? ''
  )

  const { upstreamEdges, downstreamRefs } = await collectImpactEdgesAndRefs({
    worktreePath,
    changedFiles,
    targetRef: headOid,
    gitOptions,
    signal
  })

  const fingerprint = computeSnapshotFingerprint([
    baseRef,
    targetRef,
    baseOid,
    headOid,
    JSON.stringify(changedFiles),
    fingerprintHead,
    String(combinedLength)
  ])

  return {
    scope: 'branches',
    worktreePath,
    branch: targetRef,
    baseRef,
    targetRef,
    branchComparison,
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
