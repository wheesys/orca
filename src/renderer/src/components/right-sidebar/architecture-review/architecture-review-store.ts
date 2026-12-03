import { useAppStore } from '@/store/index'
import { joinPath } from '@/lib/path'
import { getRuntimeRepoBaseRefDefault } from '@/runtime/source-control/references/runtime-repo-client'
import type {
  ArchitectureReviewFileChange,
  ArchitectureReviewReport,
  ArchitectureReviewSnapshot
} from '../../../../../shared/architecture-review/architecture-review-types'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { branchRefLabel } from '../../../../../shared/git/refs/branch-ref-label'
import type { Repo } from '../../../../../shared/repository/repo-types'

export type ArchitectureReviewMode = 'workspace' | 'branches'

export type ArchitectureReviewEntryState = {
  baseRef?: string
  snapshot: ArchitectureReviewSnapshot | null
  report: ArchitectureReviewReport | null
  reportLanguage?: string
  agentLabel?: string
  collectingSnapshot: boolean
  generatingReport: boolean
  snapshotError: string | null
  reviewError: string | null
}

export type CompareBranchSelection = {
  baseRef?: string
  targetRef?: string
}

export const EMPTY_ENTRY: ArchitectureReviewEntryState = {
  snapshot: null,
  report: null,
  collectingSnapshot: false,
  generatingReport: false,
  snapshotError: null,
  reviewError: null
}

export const reviewCacheByKey = new Map<string, ArchitectureReviewEntryState>()
export const modeByWorktree = new Map<string, ArchitectureReviewMode>()
export const compareSelectionByWorktree = new Map<string, CompareBranchSelection>()

export function architectureReviewCacheKey(
  worktreeId: string,
  mode: ArchitectureReviewMode
): string {
  return `${worktreeId}::${mode}`
}

export function openArchitectureFileAtLine(
  worktreeId: string,
  worktreePath: string,
  relativePath: string,
  line?: number
): void {
  if (!worktreeId || !worktreePath) {
    return
  }
  const absPath = joinPath(worktreePath, relativePath)
  const language = detectLanguage(relativePath)
  useAppStore.getState().openFile({
    filePath: absPath,
    relativePath,
    worktreeId,
    language,
    mode: 'edit'
  })
  if (line && line > 0) {
    requestAnimationFrame(() => {
      useAppStore.getState().setPendingEditorReveal({
        filePath: absPath,
        line,
        column: 1,
        matchLength: 0
      })
    })
  }
}

export function openArchitectureFileDiff(
  worktreeId: string,
  worktreePath: string,
  change: ArchitectureReviewFileChange,
  snapshot: ArchitectureReviewSnapshot | null
): void {
  if (!worktreeId || !worktreePath) {
    return
  }
  const absPath = joinPath(worktreePath, change.path)
  const language = detectLanguage(change.path)
  const store = useAppStore.getState()
  const bc = snapshot?.branchComparison
  if (bc?.baseOid && bc.headOid) {
    store.openBranchDiff(
      worktreeId,
      worktreePath,
      {
        path: change.path,
        status: change.status,
        ...(change.previousPath ? { oldPath: change.previousPath } : {}),
        added: change.additions,
        removed: change.deletions
      },
      {
        baseRef: bc.baseRef,
        baseOid: bc.baseOid,
        compareRef: bc.targetRef,
        headOid: bc.headOid,
        mergeBase: bc.baseOid
      },
      language
    )
    return
  }
  if (change.area === 'untracked') {
    store.openFile({
      filePath: absPath,
      relativePath: change.path,
      worktreeId,
      language,
      mode: 'edit'
    })
    return
  }
  store.openDiff(
    worktreeId,
    absPath,
    change.path,
    language,
    change.area === 'staged',
    change.previousPath ? { oldPath: change.previousPath } : undefined
  )
}

export function seedCompareBranchDefaults(input: {
  worktreeId: string
  worktreeBranch: string | null | undefined
  repo: Repo
  onChange: () => void
}): () => void {
  const { worktreeId, worktreeBranch, repo, onChange } = input
  const existing = compareSelectionByWorktree.get(worktreeId) ?? {}
  if (!existing.targetRef && worktreeBranch) {
    compareSelectionByWorktree.set(worktreeId, {
      ...existing,
      targetRef: branchRefLabel(worktreeBranch)
    })
    onChange()
  }
  if (existing.baseRef) {
    return () => {}
  }
  const workspaceEntry = reviewCacheByKey.get(architectureReviewCacheKey(worktreeId, 'workspace'))
  const seedBase = workspaceEntry?.baseRef ?? workspaceEntry?.snapshot?.baseRef
  if (seedBase) {
    const latest = compareSelectionByWorktree.get(worktreeId) ?? {}
    compareSelectionByWorktree.set(worktreeId, { ...latest, baseRef: branchRefLabel(seedBase) })
    onChange()
    return () => {}
  }
  let stale = false
  const hostId = getRepoExecutionHostId(repo)
  void getRuntimeRepoBaseRefDefault(hostId, repo.id)
    .then((res) => {
      if (stale || !res.defaultBaseRef) {
        return
      }
      const latest = compareSelectionByWorktree.get(worktreeId) ?? {}
      if (!latest.baseRef) {
        compareSelectionByWorktree.set(worktreeId, {
          ...latest,
          baseRef: branchRefLabel(res.defaultBaseRef)
        })
        onChange()
      }
    })
    .catch(() => {
      // Leave base unset when default lookup fails.
    })
  return () => {
    stale = true
  }
}
