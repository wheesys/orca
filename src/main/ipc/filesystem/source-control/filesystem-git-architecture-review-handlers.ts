import { ipcMain } from 'electron'
import type {
  ArchitectureReviewScope,
  ArchitectureReviewSnapshot,
  CollectArchitectureReviewSnapshotResult,
  GenerateArchitectureReviewResult
} from '../../../../shared/architecture-review/architecture-review-types'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { getCommitMessageModelDiscoveryHostKey } from '../../../../shared/source-control/ai/generation/commit-message-host-key'
import type { ResolvedSourceControlAiGenerationParams } from '../../../../shared/source-control/ai/source-control-ai-operation-resolution'
import { textGenerationFailureCodeFields } from '../../../../shared/text-generation/text-generation-failure-copy'
import {
  cancelGenerateArchitectureReviewLocal,
  generateArchitectureReviewFromSnapshot
} from '../../../architecture-review/architecture-review-generation'
import { ArchitectureReviewSnapshotError } from '../../../architecture-review/architecture-review-branch-snapshot'
import { collectLocalArchitectureReviewSnapshot } from '../../../architecture-review/architecture-review-snapshot'
import { resolveCommitMessageSettings } from '../../../text-generation/commit-message-text-generation'
import { prepareLocalCommitMessageAgentEnv } from '../../../text-generation/execution/commit-message-agent-environment'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import { getLocalGitOptionsForRegisteredWorktree } from '../../worktrees/local-worktree-runtime-options'
import { resolveRegisteredWorktreePath } from '../../worktrees/removal/registered-worktree-roots-cache'
import type { FilesystemHandlerContext } from '../filesystem-handler-context'
import {
  getLocalAgentRuntimeTarget,
  getLocalTextGenerationTarget,
  getRepoForSourceControlAi
} from './filesystem-source-control-ai-targets'

const LOCAL_ONLY_MESSAGE = 'Architecture Review currently supports local Git workspaces only.'

export function registerFilesystemGitArchitectureReviewHandlers(
  context: FilesystemHandlerContext,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const { store, commitMessageAgentEnv } = context

  ipc.handle(
    'git:collectArchitectureReviewSnapshot',
    async (
      _event,
      args: {
        worktreePath: string
        scope?: ArchitectureReviewScope
        baseRef?: string
        targetRef?: string
        connectionId?: string
      }
    ): Promise<CollectArchitectureReviewSnapshotResult> => {
      if (args.connectionId) {
        return { success: false, error: LOCAL_ONLY_MESSAGE, errorCode: 'local_only' }
      }
      try {
        const worktreePath = await resolveRegisteredWorktreePath(args.worktreePath, store)
        const gitOptions = getLocalGitOptionsForRegisteredWorktree(
          store,
          args.worktreePath,
          worktreePath
        )
        const snapshot = await collectLocalArchitectureReviewSnapshot({
          worktreePath,
          scope: args.scope,
          baseRef: args.baseRef,
          targetRef: args.targetRef,
          gitOptions
        })
        return { success: true, snapshot }
      } catch (error) {
        if (error instanceof ArchitectureReviewSnapshotError) {
          return {
            success: false,
            error: error.message,
            errorCode: error.code,
            errorParams: error.params
          }
        }
        const detail =
          error instanceof Error
            ? error.message
            : 'Failed to collect local architecture review snapshot.'
        return {
          success: false,
          error: detail,
          errorCode: 'snapshot_failed',
          errorParams: { detail }
        }
      }
    }
  )

  ipc.handle(
    'git:generateArchitectureReview',
    async (
      _event,
      args: {
        worktreePath: string
        repoId?: string
        snapshot: ArchitectureReviewSnapshot
        language?: string
        connectionId?: string
        sourceControlAiResolvedParams?: ResolvedSourceControlAiGenerationParams
        sourceControlAi?: GlobalSettings['sourceControlAi']
        agentCmdOverrides?: GlobalSettings['agentCmdOverrides']
      }
    ): Promise<GenerateArchitectureReviewResult> => {
      if (args.connectionId) {
        return { success: false, error: LOCAL_ONLY_MESSAGE, reviewErrorCode: 'local_only' }
      }
      const discoveryHostKey = getCommitMessageModelDiscoveryHostKey(null)
      const baseSettings = store.getSettings()
      const requestSettings = {
        ...baseSettings,
        ...(args.sourceControlAi !== undefined ? { sourceControlAi: args.sourceControlAi } : {}),
        ...(args.agentCmdOverrides !== undefined
          ? { agentCmdOverrides: args.agentCmdOverrides }
          : {})
      }
      const resolvedSettings = args.sourceControlAiResolvedParams
        ? { ok: true as const, params: args.sourceControlAiResolvedParams }
        : resolveCommitMessageSettings(
            requestSettings,
            discoveryHostKey,
            'pullRequest',
            await getRepoForSourceControlAi(store, args)
          )
      if (!resolvedSettings.ok) {
        return {
          success: false,
          error: resolvedSettings.error,
          ...textGenerationFailureCodeFields(resolvedSettings)
        }
      }
      const worktreePath = await resolveRegisteredWorktreePath(args.worktreePath, store)
      const gitOptions = getLocalGitOptionsForRegisteredWorktree(
        store,
        args.worktreePath,
        worktreePath
      )
      const localEnv = await prepareLocalCommitMessageAgentEnv(
        resolvedSettings.params.agentId,
        commitMessageAgentEnv,
        getLocalAgentRuntimeTarget(gitOptions)
      )
      if (!localEnv.ok) {
        return { success: false, error: localEnv.error }
      }
      const language =
        args.language?.trim() ||
        (baseSettings.uiLanguage !== 'system' ? baseSettings.uiLanguage : undefined)
      return generateArchitectureReviewFromSnapshot(
        args.snapshot,
        resolvedSettings.params,
        getLocalTextGenerationTarget(worktreePath, gitOptions, localEnv.env),
        language
      )
    }
  )

  ipc.handle(
    'git:cancelGenerateArchitectureReview',
    async (_event, args: { worktreePath: string; connectionId?: string }): Promise<void> => {
      if (args.connectionId) {
        return
      }
      const worktreePath = await resolveRegisteredWorktreePath(args.worktreePath, store)
      cancelGenerateArchitectureReviewLocal(worktreePath)
    }
  )
}
