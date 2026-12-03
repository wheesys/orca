import type { ArchitectureReviewScope } from '../../../../../shared/architecture-review/architecture-review-types'
import { translate } from '@/i18n/i18n'

export function createWebArchitectureReviewGitApi() {
  const unavailable = () => ({
    success: false as const,
    error: translate(
      'architectureReview.webUnavailable',
      'Architecture Review is unavailable in the web client.'
    )
  })
  return {
    collectArchitectureReviewSnapshot: async (_args: {
      worktreePath: string
      scope?: ArchitectureReviewScope
      baseRef?: string
      targetRef?: string
      connectionId?: string
    }) => unavailable(),
    generateArchitectureReview: async () => unavailable(),
    cancelGenerateArchitectureReview: () => Promise.resolve()
  }
}
