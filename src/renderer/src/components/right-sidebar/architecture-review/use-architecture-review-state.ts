import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import type { ArchitectureReviewFileChange } from '../../../../../shared/architecture-review/architecture-review-types'
import {
  formatArchitectureReviewError,
  formatArchitectureSnapshotError
} from './architecture-review-labels'
import {
  openArchitectureFileAtLine,
  openArchitectureFileDiff
} from './architecture-review-navigation'
import {
  EMPTY_COMPARE_SELECTION,
  EMPTY_ENTRY,
  architectureReviewCacheKey,
  deriveArchitectureWorkspaceMeta,
  getArchitectureReviewStoreSnapshot,
  isEmptyArchitectureSnapshot,
  patchArchitectureReviewEntry,
  resolveArchitectureRefreshTarget,
  seedCompareBranchDefaults,
  setArchitectureCompareBranches,
  setArchitectureReviewMode,
  subscribeArchitectureReviewStore,
  swapArchitectureCompareBranches,
  type ArchitectureReviewEntryState,
  type ArchitectureReviewMode
} from './architecture-review-store'

export type { ArchitectureReviewEntryState, ArchitectureReviewMode }

export function useArchitectureReviewState() {
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeGroupId = useAppStore((s) =>
    s.activeWorktreeId ? (s.activeGroupIdByWorktree[s.activeWorktreeId] ?? '') : ''
  )
  const worktree = useAppStore((s) =>
    s.activeWorktreeId
      ? (s.getKnownWorktreeById(
          s.activeWorktreeId,
          s.activeWorkspaceExecutionHostId ?? undefined
        ) ?? null)
      : null
  )
  const repo = useRepoById(worktree?.repoId ?? null)
  const t = useTranslate()
  const uiLocale = useIntlLocale()
  const requestSeqRef = useRef(0)

  const reviewState = useSyncExternalStore(
    subscribeArchitectureReviewStore,
    getArchitectureReviewStoreSnapshot
  )

  const worktreeId = activeWorktreeId ?? ''
  const {
    repoId,
    repoHostId,
    isFolder,
    isRemote,
    worktreePath,
    isLocalWorkspace,
    isLocalGitWorkspace
  } = deriveArchitectureWorkspaceMeta(worktreeId, worktree, repo)
  const mode: ArchitectureReviewMode = worktreeId
    ? (reviewState.modeByWorktree[worktreeId] ?? (isFolder ? 'global' : 'workspace'))
    : 'workspace'
  const activeKey = worktreeId ? architectureReviewCacheKey(worktreeId, mode) : ''
  const entry = activeKey ? (reviewState.entryByKey[activeKey] ?? EMPTY_ENTRY) : EMPTY_ENTRY
  const compareSelection = worktreeId
    ? (reviewState.compareSelectionByWorktree[worktreeId] ?? EMPTY_COMPARE_SELECTION)
    : EMPTY_COMPARE_SELECTION

  useEffect(() => {
    if (mode !== 'branches' || !worktreeId || !isLocalGitWorkspace || !repo) {
      return
    }
    return seedCompareBranchDefaults({
      worktreeId,
      worktreeBranch: worktree?.branch,
      repo
    })
  }, [isLocalGitWorkspace, mode, repo, worktree?.branch, worktreeId])

  const setMode = useCallback(
    (nextMode: ArchitectureReviewMode) => {
      if (worktreeId) {
        setArchitectureReviewMode(worktreeId, nextMode)
      }
    },
    [worktreeId]
  )

  const setBaseRef = useCallback(
    (baseRef: string | undefined) => {
      if (worktreeId) {
        patchArchitectureReviewEntry(architectureReviewCacheKey(worktreeId, 'workspace'), {
          baseRef
        })
      }
    },
    [worktreeId]
  )

  const setCompareBranches = useCallback(
    (baseRef: string | undefined, targetRef: string | undefined) => {
      if (worktreeId) {
        setArchitectureCompareBranches(worktreeId, baseRef, targetRef)
      }
    },
    [worktreeId]
  )

  const swapCompareBranches = useCallback(() => {
    if (worktreeId) {
      swapArchitectureCompareBranches(worktreeId)
    }
  }, [worktreeId])

  const cancel = useCallback(async () => {
    requestSeqRef.current += 1
    if (!worktreeId || !worktreePath) {
      return
    }
    patchArchitectureReviewEntry(architectureReviewCacheKey(worktreeId, mode), {
      collectingSnapshot: false,
      generatingReport: false
    })
    await window.api.git.cancelGenerateArchitectureReview({ worktreePath })
  }, [mode, worktreeId, worktreePath])

  const refresh = useCallback(
    async (options?: { baseRef?: string; targetRef?: string; mode?: ArchitectureReviewMode }) => {
      if (!worktreeId || !worktreePath || !isLocalWorkspace) {
        return
      }
      const plan = resolveArchitectureRefreshTarget({
        worktreeId,
        isFolder,
        isLocalGitWorkspace,
        options
      })
      if (!plan) {
        return
      }
      const { targetMode, targetKey, current, requestedBaseRef, requestedTargetRef } = plan

      const seq = requestSeqRef.current + 1
      requestSeqRef.current = seq
      const prevFingerprint = current.snapshot?.fingerprint
      const languageChanged = current.reportLanguage !== uiLocale

      patchArchitectureReviewEntry(targetKey, {
        ...(targetMode === 'workspace' && options?.baseRef !== undefined
          ? { baseRef: options.baseRef }
          : {}),
        collectingSnapshot: true,
        generatingReport: false,
        snapshotError: null,
        reviewError: null
      })

      const snapshotResult = await window.api.git.collectArchitectureReviewSnapshot({
        worktreePath,
        scope: targetMode,
        ...(requestedBaseRef ? { baseRef: requestedBaseRef } : {}),
        ...(requestedTargetRef ? { targetRef: requestedTargetRef } : {})
      })

      if (requestSeqRef.current !== seq) {
        return
      }
      if (!snapshotResult.success) {
        patchArchitectureReviewEntry(targetKey, {
          collectingSnapshot: false,
          generatingReport: false,
          snapshotError: formatArchitectureSnapshotError(t, snapshotResult)
        })
        return
      }

      const snapshot = snapshotResult.snapshot
      const fingerprintChanged =
        prevFingerprint !== snapshot.fingerprint ||
        languageChanged ||
        isEmptyArchitectureSnapshot(snapshot)
      patchArchitectureReviewEntry(targetKey, {
        baseRef: snapshot.baseRef,
        snapshot,
        ...(fingerprintChanged
          ? { report: null, reportLanguage: undefined, agentLabel: undefined }
          : {}),
        collectingSnapshot: false,
        generatingReport: false,
        snapshotError: null,
        reviewError: null
      })
    },
    [isFolder, isLocalGitWorkspace, isLocalWorkspace, t, uiLocale, worktreeId, worktreePath]
  )

  const generateAiReport = useCallback(async () => {
    if (!worktreeId || !worktreePath || !isLocalWorkspace) {
      return
    }
    const store = getArchitectureReviewStoreSnapshot()
    const targetMode: ArchitectureReviewMode =
      store.modeByWorktree[worktreeId] ?? (isFolder ? 'global' : 'workspace')
    const targetKey = architectureReviewCacheKey(worktreeId, targetMode)
    const current = store.entryByKey[targetKey] ?? EMPTY_ENTRY
    const snapshot = current.snapshot
    if (!snapshot || isEmptyArchitectureSnapshot(snapshot)) {
      return
    }

    const seq = requestSeqRef.current + 1
    requestSeqRef.current = seq
    patchArchitectureReviewEntry(targetKey, {
      generatingReport: true,
      reviewError: null
    })

    const reviewResult = await window.api.git.generateArchitectureReview({
      worktreePath,
      ...(repoId ? { repoId } : {}),
      snapshot,
      language: uiLocale
    })

    if (requestSeqRef.current !== seq) {
      return
    }
    if (!reviewResult.success) {
      patchArchitectureReviewEntry(targetKey, {
        generatingReport: false,
        reviewError: reviewResult.canceled ? null : formatArchitectureReviewError(t, reviewResult)
      })
      return
    }

    patchArchitectureReviewEntry(targetKey, {
      report: reviewResult.report,
      reportLanguage: uiLocale,
      agentLabel: reviewResult.agentLabel,
      generatingReport: false,
      reviewError: null
    })
  }, [isFolder, isLocalWorkspace, repoId, t, uiLocale, worktreeId, worktreePath])

  const openFileAtLine = useCallback(
    (relativePath: string, line?: number) =>
      openArchitectureFileAtLine(worktreeId, worktreePath, relativePath, line),
    [worktreeId, worktreePath]
  )

  const openFileDiff = useCallback(
    (change: ArchitectureReviewFileChange) =>
      openArchitectureFileDiff(worktreeId, worktreePath, change, entry.snapshot),
    [entry.snapshot, worktreeId, worktreePath]
  )

  return {
    worktreeId,
    worktreePath,
    activeGroupId,
    repoId,
    repoHostId,
    isFolder,
    isRemote,
    isLocalWorkspace,
    isLocalGitWorkspace,
    mode,
    setMode,
    compareSelection,
    setCompareBranches,
    swapCompareBranches,
    entry,
    setBaseRef,
    refresh,
    generateAiReport,
    cancel,
    openFileAtLine,
    openFileDiff
  }
}
