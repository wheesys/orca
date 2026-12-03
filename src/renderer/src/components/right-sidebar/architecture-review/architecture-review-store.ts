import { getRuntimeRepoBaseRefDefault } from '@/runtime/source-control/references/runtime-repo-client'
import type {
  ArchitectureReviewReport,
  ArchitectureReviewScope,
  ArchitectureReviewSnapshot
} from '../../../../../shared/architecture-review/architecture-review-types'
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

export type ArchitectureReviewStoreState = {
  entryByKey: Readonly<Record<string, ArchitectureReviewEntryState>>
  modeByWorktree: Readonly<Record<string, ArchitectureReviewMode>>
  compareSelectionByWorktree: Readonly<Record<string, CompareBranchSelection>>
}

export const EMPTY_ENTRY: ArchitectureReviewEntryState = {
  snapshot: null,
  report: null,
  collectingSnapshot: false,
  generatingReport: false,
  snapshotError: null,
  reviewError: null
}

export const EMPTY_COMPARE_SELECTION: CompareBranchSelection = {}

let storeState: ArchitectureReviewStoreState = {
  entryByKey: {},
  modeByWorktree: {},
  compareSelectionByWorktree: {}
}

const listeners = new Set<() => void>()

export function subscribeArchitectureReviewStore(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getArchitectureReviewStoreSnapshot(): ArchitectureReviewStoreState {
  return storeState
}

function updateStoreState(
  updater: (prev: ArchitectureReviewStoreState) => ArchitectureReviewStoreState
): void {
  const next = updater(storeState)
  if (next === storeState) {
    return
  }
  storeState = next
  for (const listener of listeners) {
    listener()
  }
}

export function patchArchitectureReviewEntry(
  targetKey: string,
  patch: Partial<ArchitectureReviewEntryState>
): void {
  updateStoreState((prev) => {
    const current = prev.entryByKey[targetKey] ?? EMPTY_ENTRY
    return {
      ...prev,
      entryByKey: {
        ...prev.entryByKey,
        [targetKey]: { ...current, ...patch }
      }
    }
  })
}

export function setArchitectureReviewMode(
  worktreeId: string,
  nextMode: ArchitectureReviewMode
): void {
  updateStoreState((prev) => {
    if (prev.modeByWorktree[worktreeId] === nextMode) {
      return prev
    }
    return {
      ...prev,
      modeByWorktree: {
        ...prev.modeByWorktree,
        [worktreeId]: nextMode
      }
    }
  })
}

export function setArchitectureCompareBranches(
  worktreeId: string,
  baseRef: string | undefined,
  targetRef: string | undefined
): void {
  updateStoreState((prev) => ({
    ...prev,
    compareSelectionByWorktree: {
      ...prev.compareSelectionByWorktree,
      [worktreeId]: { baseRef, targetRef }
    }
  }))
}

export function swapArchitectureCompareBranches(worktreeId: string): void {
  updateStoreState((prev) => {
    const current = prev.compareSelectionByWorktree[worktreeId] ?? EMPTY_COMPARE_SELECTION
    return {
      ...prev,
      compareSelectionByWorktree: {
        ...prev.compareSelectionByWorktree,
        [worktreeId]: { baseRef: current.targetRef, targetRef: current.baseRef }
      }
    }
  })
}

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
  const targetMode = options?.mode ?? storeState.modeByWorktree[worktreeId] ?? fallbackMode
  if (targetMode !== 'global' && !isLocalGitWorkspace) {
    return null
  }
  const targetKey = architectureReviewCacheKey(worktreeId, targetMode)
  const current = storeState.entryByKey[targetKey] ?? EMPTY_ENTRY
  const storedCompare = storeState.compareSelectionByWorktree[worktreeId] ?? EMPTY_COMPARE_SELECTION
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

export function seedCompareBranchDefaults(input: {
  worktreeId: string
  worktreeBranch: string | null | undefined
  repo: Repo
}): () => void {
  const { worktreeId, worktreeBranch, repo } = input
  const existing = storeState.compareSelectionByWorktree[worktreeId] ?? EMPTY_COMPARE_SELECTION
  if (!existing.targetRef && worktreeBranch) {
    setArchitectureCompareBranches(worktreeId, existing.baseRef, branchRefLabel(worktreeBranch))
  }
  if (existing.baseRef) {
    return () => {}
  }
  const workspaceEntry = storeState.entryByKey[architectureReviewCacheKey(worktreeId, 'workspace')]
  const seedBase = workspaceEntry?.baseRef ?? workspaceEntry?.snapshot?.baseRef
  if (seedBase) {
    const latest = storeState.compareSelectionByWorktree[worktreeId] ?? EMPTY_COMPARE_SELECTION
    setArchitectureCompareBranches(worktreeId, branchRefLabel(seedBase), latest.targetRef)
    return () => {}
  }
  let stale = false
  const hostId = getRepoExecutionHostId(repo)
  void getRuntimeRepoBaseRefDefault(hostId, repo.id)
    .then((res) => {
      if (stale || !res.defaultBaseRef) {
        return
      }
      const latest = storeState.compareSelectionByWorktree[worktreeId] ?? EMPTY_COMPARE_SELECTION
      if (!latest.baseRef) {
        setArchitectureCompareBranches(
          worktreeId,
          branchRefLabel(res.defaultBaseRef),
          latest.targetRef
        )
      }
    })
    .catch(() => {
      // Leave base unset when default lookup fails.
    })
  return () => {
    stale = true
  }
}
