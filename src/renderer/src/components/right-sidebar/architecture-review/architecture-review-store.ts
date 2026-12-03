import { useAppStore } from '@/store/index'
import { joinPath } from '@/lib/path'
import { getRuntimeRepoBaseRefDefault } from '@/runtime/source-control/references/runtime-repo-client'
import type {
  ArchitectureReviewFileChange,
  ArchitectureReviewReport,
  ArchitectureReviewScope,
  ArchitectureReviewSnapshot
} from '../../../../../shared/architecture-review/architecture-review-types'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import { branchRefLabel } from '../../../../../shared/git/refs/branch-ref-label'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'

export type ArchitectureReviewMode = ArchitectureReviewScope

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

export function resolveArchitectureRefreshTarget(input: {
  worktreeId: string
  isFolder: boolean
  isLocalGitWorkspace: boolean
  options?: { baseRef?: string; targetRef?: string; mode?: ArchitectureReviewMode }
}): {
  targetMode: ArchitectureReviewMode
  targetKey: string
  current: ArchitectureReviewEntryState
  requestedBaseRef?: string
  requestedTargetRef?: string
} | null {
  const { worktreeId, isFolder, isLocalGitWorkspace, options } = input
  const fallbackMode: ArchitectureReviewMode = isFolder ? 'global' : 'workspace'
  const targetMode = options?.mode ?? modeByWorktree.get(worktreeId) ?? fallbackMode
  if (targetMode !== 'global' && !isLocalGitWorkspace) {
    return null
  }
  const targetKey = architectureReviewCacheKey(worktreeId, targetMode)
  const current = reviewCacheByKey.get(targetKey) ?? EMPTY_ENTRY
  const storedCompare = compareSelectionByWorktree.get(worktreeId) ?? {}
  const requestedBaseRef =
    targetMode === 'branches'
      ? (options?.baseRef ?? storedCompare.baseRef)
      : targetMode === 'workspace'
        ? (options?.baseRef ?? current.baseRef)
        : undefined
  const requestedTargetRef =
    targetMode === 'branches' ? (options?.targetRef ?? storedCompare.targetRef) : undefined
  if (targetMode === 'branches' && (!requestedBaseRef || !requestedTargetRef)) {
    return null
  }
  return { targetMode, targetKey, current, requestedBaseRef, requestedTargetRef }
}

export function isEmptyArchitectureSnapshot(snapshot: ArchitectureReviewSnapshot): boolean {
  return snapshot.scope === 'global'
    ? (snapshot.globalScan?.scannedCodeFiles ?? 0) === 0
    : snapshot.changedFiles.length === 0
}

export function deriveArchitectureWorkspaceMeta(
  worktreeId: string,
  worktree: { path?: string; hostId?: string } | null,
  repo: Repo | null
) {
  const scope = parseWorkspaceKey(worktreeId)
  const isFolder = scope?.type === 'folder' || (repo ? isFolderRepo(repo) : false)
  const isRemote = Boolean(
    worktree &&
    (worktree.hostId?.startsWith('ssh:') ||
      worktree.hostId?.startsWith('runtime:') ||
      (repo && getRepoExecutionHostId(repo) !== 'local'))
  )
  const worktreePath = worktree?.path ?? ''
  const isLocalWorkspace = Boolean(worktreeId && worktreePath && !isRemote)
  return {
    repoId: repo?.id ?? null,
    repoHostId: repo ? getRepoExecutionHostId(repo) : LOCAL_EXECUTION_HOST_ID,
    isFolder,
    isRemote,
    worktreePath,
    isLocalWorkspace,
    isLocalGitWorkspace: Boolean(isLocalWorkspace && !isFolder)
  }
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
