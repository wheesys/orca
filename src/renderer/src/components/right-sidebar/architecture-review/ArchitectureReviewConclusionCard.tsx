import React from 'react'
import type {
  ArchitectureReviewConclusionVerdict,
  ArchitectureReviewReport,
  ArchitectureReviewScope
} from '../../../../../shared/architecture-review/architecture-review-types'
import { Badge } from '@/components/ui/badge'
import { useTranslate } from '@/i18n/use-translate'
import { conclusionVerdictLabel } from './architecture-review-labels'

type ArchitectureReviewConclusionCardProps = {
  report: ArchitectureReviewReport
  scope?: ArchitectureReviewScope
  agentLabel?: string
}

const VERDICT_BADGE_VARIANT: Record<
  ArchitectureReviewConclusionVerdict,
  'destructive' | 'secondary' | 'outline'
> = {
  blocked: 'destructive',
  caution: 'secondary',
  ready: 'outline'
}

export function ArchitectureReviewConclusionCard({
  report,
  scope,
  agentLabel
}: ArchitectureReviewConclusionCardProps): React.JSX.Element {
  const t = useTranslate()
  const conclusion = report.conclusion

  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
          {conclusion
            ? scope === 'global'
              ? t('architectureReview.globalScan.healthTitle', 'Architecture Health')
              : t('architectureReview.conclusion.title', 'Comparison Conclusion')
            : t('architectureReview.summary.title', 'Architectural Summary')}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {conclusion && (
            <Badge variant={VERDICT_BADGE_VARIANT[conclusion.verdict]}>
              {conclusionVerdictLabel(t, conclusion.verdict)}
            </Badge>
          )}
          {agentLabel && <Badge variant="outline">{agentLabel}</Badge>}
        </div>
      </div>

      {conclusion ? (
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-xs font-medium text-foreground leading-relaxed">
            {conclusion.headline}
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {conclusion.recommendation}
          </p>
          {conclusion.keyDifferences.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 text-xs text-foreground/90">
              {conclusion.keyDifferences.map((diff) => (
                <li key={diff}>{diff}</li>
              ))}
            </ul>
          )}
          <div className="border-t border-border/60 pt-2">
            <p className="text-xs text-muted-foreground leading-relaxed">{report.summary}</p>
          </div>
        </div>
      ) : (
        <p className="mt-1.5 text-xs text-foreground leading-relaxed">{report.summary}</p>
      )}
    </div>
  )
}
