import { ipcRenderer } from 'electron'
import type {
  ArchitectureReviewScope,
  ArchitectureReviewSnapshot
} from '../../../shared/architecture-review/architecture-review-types'

export const architectureReviewGitBridge = {
  collectArchitectureReviewSnapshot: (args: {
    worktreePath: string
    scope?: ArchitectureReviewScope
    baseRef?: string
    targetRef?: string
    connectionId?: string
  }) => ipcRenderer.invoke('git:collectArchitectureReviewSnapshot', args),
  generateArchitectureReview: (args: {
    worktreePath: string
    repoId?: string
    snapshot: ArchitectureReviewSnapshot
    language?: string
    connectionId?: string
    sourceControlAiResolvedParams?: unknown
    sourceControlAi?: unknown
    agentCmdOverrides?: Record<string, string>
  }) => ipcRenderer.invoke('git:generateArchitectureReview', args),
  cancelGenerateArchitectureReview: (args: {
    worktreePath: string
    connectionId?: string
  }): Promise<void> => ipcRenderer.invoke('git:cancelGenerateArchitectureReview', args)
}
