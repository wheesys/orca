import type { FindingsPromptOptions } from '../../../../../shared/architecture-review/architecture-review-prompt'
import type {
  ArchitectureReviewConclusionVerdict,
  ArchitectureReviewFileStatus,
  ArchitectureReviewFindingCategory,
  ArchitectureReviewFlowNodeKind,
  ArchitectureReviewGlobalHotspotReason,
  ArchitectureReviewRiskLevel,
  ArchitectureReviewScope,
  ArchitectureReviewSnapshot,
  CollectArchitectureReviewSnapshotResult,
  GenerateArchitectureReviewResult
} from '../../../../../shared/architecture-review/architecture-review-types'
import type { Translate } from '@/i18n/use-translate'
import { textGenerationErrorText } from '@/lib/text-generation/text-generation-error-copy'

export function conclusionVerdictLabel(
  t: Translate,
  verdict: ArchitectureReviewConclusionVerdict
): string {
  switch (verdict) {
    case 'ready':
      return t('architectureReview.conclusion.verdictReady', 'Ready')
    case 'caution':
      return t('architectureReview.conclusion.verdictCaution', 'Needs attention')
    case 'blocked':
      return t('architectureReview.conclusion.verdictBlocked', 'High risk')
  }
}

export function riskLabel(t: Translate, risk: ArchitectureReviewRiskLevel): string {
  switch (risk) {
    case 'high':
      return t('architectureReview.risk.high', 'High')
    case 'medium':
      return t('architectureReview.risk.medium', 'Medium')
    case 'low':
      return t('architectureReview.risk.low', 'Low')
  }
}

export function fileStatusLabel(t: Translate, status: ArchitectureReviewFileStatus): string {
  switch (status) {
    case 'added':
      return t('architectureReview.fileStatus.added', 'A')
    case 'modified':
      return t('architectureReview.fileStatus.modified', 'M')
    case 'deleted':
      return t('architectureReview.fileStatus.deleted', 'D')
    case 'renamed':
      return t('architectureReview.fileStatus.renamed', 'R')
  }
}

export function flowNodeKindLabel(t: Translate, kind: ArchitectureReviewFlowNodeKind): string {
  switch (kind) {
    case 'entry':
      return t('architectureReview.flowNodeKind.entry', 'Entry')
    case 'new':
      return t('architectureReview.flowNodeKind.new', 'New')
    case 'modified':
      return t('architectureReview.flowNodeKind.modified', 'Modified')
    case 'downstream':
      return t('architectureReview.flowNodeKind.downstream', 'Downstream')
    case 'side-effect':
      return t('architectureReview.flowNodeKind.sideEffect', 'Side effect')
  }
}

export function findingCategoryLabel(
  t: Translate,
  category: ArchitectureReviewFindingCategory
): string {
  switch (category) {
    case 'architecture':
      return t('architectureReview.category.architecture', 'Architecture')
    case 'data-flow':
      return t('architectureReview.category.dataFlow', 'Data flow')
    case 'compatibility':
      return t('architectureReview.category.compatibility', 'Compatibility')
    case 'performance':
      return t('architectureReview.category.performance', 'Performance')
    case 'missing-update':
      return t('architectureReview.category.missingUpdate', 'Missing update')
    case 'security':
      return t('architectureReview.category.security', 'Security')
  }
}

export function hotspotReasonLabel(
  t: Translate,
  reason: ArchitectureReviewGlobalHotspotReason
): string {
  switch (reason) {
    case 'hub':
      return t('architectureReview.globalScan.hotspotHub', 'Hub')
    case 'large':
      return t('architectureReview.globalScan.hotspotLarge', 'Large')
    case 'high-coupling':
      return t('architectureReview.globalScan.hotspotHighCoupling', 'High coupling')
  }
}

export function buildFindingsPromptOptions(
  t: Translate,
  summary?: string,
  scope?: ArchitectureReviewScope
): FindingsPromptOptions {
  return {
    summary,
    intro:
      scope === 'global'
        ? t(
            'architectureReview.prompt.globalIntro',
            'Please investigate the following whole-repository architecture review findings first. Do NOT modify any code directly—verify whether each issue is real, analyze the root cause and impact, and report your findings and proposed plan before making any changes:'
          )
        : t(
            'architectureReview.prompt.intro',
            'Please investigate the following architecture review findings first. Do NOT modify any code directly—verify whether each issue is real, analyze the root cause and impact, and report your findings and proposed plan before making any changes:'
          ),
    contextLabel: t('architectureReview.prompt.context', 'Context'),
    generalLocation: t('architectureReview.prompt.general', 'general'),
    suggestionLabel: t('architectureReview.prompt.suggestion', 'Suggestion'),
    severityLabels: {
      high: riskLabel(t, 'high'),
      medium: riskLabel(t, 'medium'),
      low: riskLabel(t, 'low')
    },
    categoryLabels: {
      architecture: findingCategoryLabel(t, 'architecture'),
      'data-flow': findingCategoryLabel(t, 'data-flow'),
      compatibility: findingCategoryLabel(t, 'compatibility'),
      performance: findingCategoryLabel(t, 'performance'),
      'missing-update': findingCategoryLabel(t, 'missing-update'),
      security: findingCategoryLabel(t, 'security')
    }
  }
}

export function formatArchitectureSnapshotError(
  t: Translate,
  result: Extract<CollectArchitectureReviewSnapshotResult, { success: false }>
): string {
  if (!result.errorCode) {
    return result.error
  }
  switch (result.errorCode) {
    case 'local_only':
      return t(
        'architectureReview.errors.localOnly',
        'Architecture Review currently supports local Git workspaces only.'
      )
    case 'invalid_ref':
      return t('architectureReview.errors.invalidRef', 'Invalid Git branch reference: {{ref}}', {
        ref: result.errorParams?.ref ?? ''
      })
    case 'ref_not_found':
      return t('architectureReview.errors.refNotFound', 'Git branch or commit not found: {{ref}}', {
        ref: result.errorParams?.ref ?? ''
      })
    case 'snapshot_failed':
      return t(
        'architectureReview.errors.snapshotFailed',
        'Failed to collect Git diff snapshot: {{detail}}',
        { detail: result.errorParams?.detail ?? result.error }
      )
  }
}

export function formatArchitectureReviewError(
  t: Translate,
  result: Extract<GenerateArchitectureReviewResult, { success: false }>
): string {
  if (result.reviewErrorCode === 'local_only') {
    return t(
      'architectureReview.errors.localOnly',
      'Architecture Review currently supports local Git workspaces only.'
    )
  }
  if (result.reviewErrorCode === 'parse_failed') {
    return t(
      'architectureReview.errors.parseFailed',
      'Failed to parse AI architecture review output: {{detail}}',
      { detail: result.reviewErrorDetail ?? result.error }
    )
  }
  return textGenerationErrorText(result)
}

export function formatSnapshotEmptyMessage(
  t: Translate,
  snapshot: Pick<ArchitectureReviewSnapshot, 'globalScan' | 'branchComparison' | 'baseRef'>
): string {
  if (snapshot.globalScan) {
    return t(
      'architectureReview.globalScan.noFiles',
      'No analyzable source files found in this workspace.'
    )
  }
  if (snapshot.branchComparison) {
    return t(
      'architectureReview.branchCompare.noDifferences',
      'No file differences found between {{baseRef}} and {{targetRef}}.',
      {
        baseRef: snapshot.branchComparison.baseRef,
        targetRef: snapshot.branchComparison.targetRef
      }
    )
  }
  return t('architectureReview.noChanges', 'No changes found against {{baseRef}}.', {
    baseRef: snapshot.baseRef
  })
}
