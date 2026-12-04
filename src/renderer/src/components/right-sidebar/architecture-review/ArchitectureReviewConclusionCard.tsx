import React from 'react'
import { Loader2, RefreshCw, Sparkles } from 'lucide-react'
import type {
  ArchitectureReviewConclusionVerdict,
  ArchitectureReviewReport,
  ArchitectureReviewScope
} from '../../../../../shared/architecture-review/architecture-review-types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { conclusionVerdictLabel } from './architecture-review-labels'

type ArchitectureReviewConclusionCardProps = {
  report: ArchitectureReviewReport | null
  scope?: ArchitectureReviewScope
  agentLabel?: string
  generatingReport: boolean
  onGenerateAi: () => void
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
  agentLabel,
  generatingReport,
  onGenerateAi
}: ArchitectureReviewConclusionCardProps): React.JSX.Element {
  const t = useTranslate()

  if (generatingReport) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 shrink-0 animate-spin" />
        <span>
          {t(
            'architectureReview.generating',
            'Generating flow diagrams and architectural review...'
          )}
        </span>
      </div>
    )
  }

  if (!report) {
    return (
      <div className="rounded-lg border border-border bg-card p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Sparkles className="size-3.5 text-muted-foreground" />
            {t('architectureReview.aiCard.title', 'AI Deep Analysis')}
          </span>
          <Button type="button" variant="default" size="toolbar" onClick={onGenerateAi}>
            <Sparkles className="size-3" />
            <span>{t('architectureReview.aiCard.cta', 'Run AI Analysis')}</span>
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
          {t(
            'architectureReview.aiCard.description',
            'Static scan is ready (0 tokens). Run AI on demand for summary, flow diagrams, and review findings.'
          )}
        </p>
      </div>
    )
  }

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
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            onClick={onGenerateAi}
            aria-label={t('architectureReview.aiCard.regenerate', 'Regenerate AI analysis')}
            title={t('architectureReview.aiCard.regenerate', 'Regenerate AI analysis')}
          >
            <RefreshCw className="size-3" />
          </Button>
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
