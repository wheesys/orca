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
    collectArchitectureReviewSnapshot: async () => unavailable(),
    generateArchitectureReview: async () => unavailable(),
    cancelGenerateArchitectureReview: () => Promise.resolve()
  }
}
