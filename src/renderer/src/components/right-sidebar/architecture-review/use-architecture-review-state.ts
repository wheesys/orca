import { useCallback, useEffect, useRef, useState } from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import type { ArchitectureReviewFileChange } from '../../../../../shared/architecture-review/architecture-review-types'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import {
  formatArchitectureReviewError,
  formatArchitectureSnapshotError
} from './architecture-review-labels'
import {
  EMPTY_ENTRY,
  architectureReviewCacheKey,
  compareSelectionByWorktree,
  modeByWorktree,
  openArchitectureFileAtLine,
  openArchitectureFileDiff,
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
  const repoId = repo?.id ?? null
  const repoHostId = repo ? getRepoExecutionHostId(repo) : LOCAL_EXECUTION_HOST_ID
  const scope = parseWorkspaceKey(worktreeId)
  const isFolder = scope?.type === 'folder' || (repo ? isFolderRepo(repo) : false)
  const isRemote = Boolean(
    worktree &&
    (worktree.hostId?.startsWith('ssh:') ||
      worktree.hostId?.startsWith('runtime:') ||
      (repo && getRepoExecutionHostId(repo) !== 'local'))
  )
  const worktreePath = worktree?.path ?? ''
  const isLocalGitWorkspace = Boolean(worktreeId && worktreePath && !isFolder && !isRemote)
  const mode: ArchitectureReviewMode = worktreeId
    ? (modeByWorktree.get(worktreeId) ?? 'workspace')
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
      if (!worktreeId || !worktreePath || !isLocalGitWorkspace) {
        return
      }
      const targetMode = options?.mode ?? modeByWorktree.get(worktreeId) ?? 'workspace'
      const targetKey = architectureReviewCacheKey(worktreeId, targetMode)
      const current = reviewCacheByKey.get(targetKey) ?? EMPTY_ENTRY
      const storedCompare = compareSelectionByWorktree.get(worktreeId) ?? {}
      const requestedBaseRef =
        targetMode === 'branches'
          ? (options?.baseRef ?? storedCompare.baseRef)
          : (options?.baseRef ?? current.baseRef)
      const requestedTargetRef =
        targetMode === 'branches' ? (options?.targetRef ?? storedCompare.targetRef) : undefined

      if (targetMode === 'branches' && (!requestedBaseRef || !requestedTargetRef)) {
        return
      }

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
      if (snapshot.changedFiles.length === 0) {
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
    [isLocalGitWorkspace, patchEntry, repoId, t, uiLocale, worktreeId, worktreePath]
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
