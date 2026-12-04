import { createHash } from 'node:crypto'
import type {
  ArchitectureReviewFileArea,
  ArchitectureReviewFileChange,
  ArchitectureReviewFileStatus
} from '../../shared/architecture-review/architecture-review-types'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import type { LocalGitOptions } from './architecture-review-git-ref-scan'
import {
  filterDiffPatchForArchitecture,
  normalizeSnapshotRelPath
} from './architecture-review-path-filters'

export const MAX_DIFF_PATCH_CHARS = 12_000
export const MAX_DIFF_PER_FILE_CHARS = 1_500

const FORBIDDEN_REF_CHARS = '~^:?*[\\'

function hasForbiddenRefChar(ref: string): boolean {
  for (const char of ref) {
    const code = char.charCodeAt(0)
    if (code <= 0x20 || code === 0x7f || FORBIDDEN_REF_CHARS.includes(char)) {
      return true
    }
  }
  return false
}

export function isSafeBranchRefInput(ref: string): boolean {
  if (
    !ref ||
    ref.startsWith('-') ||
    ref.startsWith('/') ||
    ref.endsWith('/') ||
    ref.endsWith('.')
  ) {
    return false
  }
  if (ref.includes('..') || ref.includes('@{') || hasForbiddenRefChar(ref)) {
    return false
  }
  const parts = ref.split('/')
  return (
    parts.length >= 1 &&
    parts.every(
      (part) =>
        part.length > 0 &&
        part !== '.' &&
        part !== '..' &&
        !part.startsWith('.') &&
        !part.endsWith('.lock')
    )
  )
}

export async function runGitSafe(
  cwd: string,
  gitOptions: LocalGitOptions,
  args: string[],
  signal?: AbortSignal
): Promise<string | null> {
  try {
    const { stdout } = await gitExecFileAsync(args, {
      cwd,
      ...gitOptions,
      maxBuffer: 10 * 1024 * 1024,
      signal
    })
    return stdout
  } catch {
    return null
  }
}

export function mapGitStatusCode(code: string): ArchitectureReviewFileStatus {
  const ch = code[0]?.toUpperCase()
  if (ch === 'A') {
    return 'added'
  }
  if (ch === 'D') {
    return 'deleted'
  }
  if (ch === 'R') {
    return 'renamed'
  }
  return 'modified'
}

export function parseNumstat(
  output: string | null
): Map<string, { additions: number; deletions: number }> {
  const stats = new Map<string, { additions: number; deletions: number }>()
  if (!output) {
    return stats
  }
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) {
      continue
    }
    const parts = line.split('\t')
    if (parts.length < 3) {
      continue
    }
    const additions = Number.parseInt(parts[0], 10)
    const deletions = Number.parseInt(parts[1], 10)
    const filePath = normalizeSnapshotRelPath(parts.at(-1) ?? '')
    stats.set(filePath, {
      additions: Number.isFinite(additions) ? additions : 0,
      deletions: Number.isFinite(deletions) ? deletions : 0
    })
  }
  return stats
}

export function parseDiffNameStatusEntries(
  nameStatusRaw: string | null,
  numstats: Map<string, { additions: number; deletions: number }>,
  resolveArea: (relPath: string) => ArchitectureReviewFileArea
): Map<string, ArchitectureReviewFileChange> {
  const changesByPath = new Map<string, ArchitectureReviewFileChange>()
  for (const line of (nameStatusRaw ?? '').split(/\r?\n/)) {
    if (!line.trim()) {
      continue
    }
    const cols = line.split('\t')
    const status = mapGitStatusCode(cols[0] ?? 'M')
    const relPath = normalizeSnapshotRelPath(
      status === 'renamed' ? (cols[2] ?? cols[1] ?? '') : (cols[1] ?? '')
    )
    if (!relPath) {
      continue
    }
    const previousPath =
      status === 'renamed' && cols[1] ? normalizeSnapshotRelPath(cols[1]) : undefined
    const counts = numstats.get(relPath) ?? { additions: 0, deletions: 0 }
    changesByPath.set(relPath, {
      path: relPath,
      status,
      ...(previousPath ? { previousPath } : {}),
      area: resolveArea(relPath),
      additions: counts.additions,
      deletions: counts.deletions
    })
  }
  return changesByPath
}

export function finalizeSnapshotDiffPatch(
  rawDiff: string,
  extraChunks: readonly string[] = []
): {
  diffPatch: string
  truncatedDiff: boolean
  combinedLength: number
  fingerprintHead: string
} {
  const filteredDiff = filterDiffPatchForArchitecture(rawDiff, MAX_DIFF_PER_FILE_CHARS)
  const combinedPatch = [filteredDiff, ...extraChunks].filter(Boolean).join('\n')
  const truncatedDiff = combinedPatch.length > MAX_DIFF_PATCH_CHARS
  const diffPatch = truncatedDiff
    ? `${combinedPatch.slice(0, MAX_DIFF_PATCH_CHARS)}\n\n...(diff truncated for snapshot)`
    : combinedPatch
  return {
    diffPatch,
    truncatedDiff,
    combinedLength: combinedPatch.length,
    fingerprintHead: combinedPatch.slice(0, 16_000)
  }
}

export function computeSnapshotFingerprint(parts: readonly string[]): string {
  const hash = createHash('sha256')
  for (const part of parts) {
    hash.update(part).update('\0')
  }
  return hash.digest('hex').slice(0, 16)
}
