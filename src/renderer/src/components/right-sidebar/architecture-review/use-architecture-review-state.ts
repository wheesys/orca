import { useCallback, useEffect, useRef, useState } from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import type { ArchitectureReviewFileChange } from '../../../../../shared/architecture-review/architecture-review-types'
import {
  formatArchitectureReviewError,
  formatArchitectureSnapshotError
} from './architecture-review-labels'
import {
  EMPTY_ENTRY,
  architectureReviewCacheKey,
  compareSelectionByWorktree,
  deriveArchitectureWorkspaceMeta,
  isEmptyArchitectureSnapshot,
  modeByWorktree,
  openArchitectureFileAtLine,
  openArchitectureFileDiff,
  resolveArchitectureRefreshTarget,
  reviewCacheByKey,
  seedCompareBranchDefaults,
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
  const [, setRevision] = useState(0)
  const requestSeqRef = useRef(0)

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
    ? (modeByWorktree.get(worktreeId) ?? (isFolder ? 'global' : 'workspace'))
    : 'workspace'
  const activeKey = worktreeId ? architectureReviewCacheKey(worktreeId, mode) : ''
  const entry = activeKey ? (reviewCacheByKey.get(activeKey) ?? EMPTY_ENTRY) : EMPTY_ENTRY
  const compareSelection = worktreeId ? (compareSelectionByWorktree.get(worktreeId) ?? {}) : {}

  const patchEntry = useCallback(
    (targetKey: string, patch: Partial<ArchitectureReviewEntryState>) => {
      const prev = reviewCacheByKey.get(targetKey) ?? EMPTY_ENTRY
      reviewCacheByKey.set(targetKey, { ...prev, ...patch })
      setRevision((n) => n + 1)
    },
    []
  )

  useEffect(() => {
    if (mode !== 'branches' || !worktreeId || !isLocalGitWorkspace || !repo) {
      return
    }
    return seedCompareBranchDefaults({
      worktreeId,
      worktreeBranch: worktree?.branch,
      repo,
      onChange: () => setRevision((n) => n + 1)
    })
  }, [isLocalGitWorkspace, mode, repo, worktree?.branch, worktreeId])

  const setMode = useCallback(
    (nextMode: ArchitectureReviewMode) => {
      if (!worktreeId) {
        return
      }
      modeByWorktree.set(worktreeId, nextMode)
      setRevision((n) => n + 1)
    },
    [worktreeId]
  )

  const setBaseRef = useCallback(
    (baseRef: string | undefined) => {
      if (!worktreeId) {
        return
      }
      patchEntry(architectureReviewCacheKey(worktreeId, 'workspace'), { baseRef })
    },
    [patchEntry, worktreeId]
  )

  const setCompareBranches = useCallback(
    (baseRef: string | undefined, targetRef: string | undefined) => {
      if (!worktreeId) {
        return
      }
      compareSelectionByWorktree.set(worktreeId, { baseRef, targetRef })
      setRevision((n) => n + 1)
    },
    [worktreeId]
  )

  const swapCompareBranches = useCallback(() => {
    if (!worktreeId) {
      return
    }
    const prev = compareSelectionByWorktree.get(worktreeId) ?? {}
    compareSelectionByWorktree.set(worktreeId, {
      baseRef: prev.targetRef,
      targetRef: prev.baseRef
    })
    setRevision((n) => n + 1)
  }, [worktreeId])

  const cancel = useCallback(async () => {
    requestSeqRef.current += 1
    if (!worktreeId || !worktreePath) {
      return
    }
    patchEntry(architectureReviewCacheKey(worktreeId, mode), {
      collectingSnapshot: false,
      generatingReport: false
    })
    await window.api.git.cancelGenerateArchitectureReview({ worktreePath })
  }, [mode, patchEntry, worktreeId, worktreePath])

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

      patchEntry(targetKey, {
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
        patchEntry(targetKey, {
          collectingSnapshot: false,
          generatingReport: false,
          snapshotError: formatArchitectureSnapshotError(t, snapshotResult)
        })
        return
      }

      const snapshot = snapshotResult.snapshot
      if (isEmptyArchitectureSnapshot(snapshot)) {
        patchEntry(targetKey, {
          baseRef: snapshot.baseRef,
          snapshot,
          report: null,
          agentLabel: undefined,
          collectingSnapshot: false,
          generatingReport: false,
          snapshotError: null,
          reviewError: null
        })
        return
      }

      const fingerprintChanged = prevFingerprint !== snapshot.fingerprint || languageChanged
      patchEntry(targetKey, {
        baseRef: snapshot.baseRef,
        snapshot,
        ...(fingerprintChanged
          ? { report: null, reportLanguage: undefined, agentLabel: undefined }
          : {}),
        collectingSnapshot: false,
        generatingReport: true,
        snapshotError: null,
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
        patchEntry(targetKey, {
          generatingReport: false,
          reviewError: reviewResult.canceled ? null : formatArchitectureReviewError(t, reviewResult)
        })
        return
      }

      patchEntry(targetKey, {
        report: reviewResult.report,
        reportLanguage: uiLocale,
        agentLabel: reviewResult.agentLabel,
        generatingReport: false,
        reviewError: null
      })
    },
    [
      isFolder,
      isLocalGitWorkspace,
      isLocalWorkspace,
      patchEntry,
      repoId,
      t,
      uiLocale,
      worktreeId,
      worktreePath
    ]
  )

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
    cancel,
    openFileAtLine,
    openFileDiff
  }
}
