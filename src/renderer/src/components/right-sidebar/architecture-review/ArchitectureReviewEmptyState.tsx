import React from 'react'
import { GitCompare, Network, RefreshCw, ScanSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { ArchitectureReviewMode } from './architecture-review-store'

type ArchitectureReviewEmptyStateProps = {
  mode: ArchitectureReviewMode
  canRefresh: boolean
  onRefresh: () => void
}

export function ArchitectureReviewEmptyState({
  mode,
  canRefresh,
  onRefresh
}: ArchitectureReviewEmptyStateProps): React.JSX.Element {
  const t = useTranslate()

  const Icon = mode === 'global' ? ScanSearch : mode === 'branches' ? GitCompare : Network

  const title =
    mode === 'global'
      ? t('architectureReview.globalScan.emptyTitle', 'Scan the whole repository architecture')
      : mode === 'branches'
        ? t(
            'architectureReview.branchCompare.emptyTitle',
            'Compare two branches to review architectural differences'
          )
        : t('architectureReview.empty.title', 'Inspect changes after files are written to disk')

  const description =
    mode === 'global'
      ? t(
          'architectureReview.globalScan.emptyDescription',
          'Maps module dependencies, circular links, high-coupling hotspots, and generates a whole-repo health report.'
        )
      : mode === 'branches'
        ? t(
            'architectureReview.branchCompare.emptyDescription',
            'Select a base and target branch above to map impacted modules, flow changes, and merge readiness.'
          )
        : t(
            'architectureReview.empty.description',
            'Maps upstream/downstream references, diagrams new execution flows, and highlights architectural risks.'
          )

  const cta =
    mode === 'global'
      ? t('architectureReview.globalScan.emptyCta', 'Run Global Scan')
      : mode === 'branches'
        ? t('architectureReview.branchCompare.emptyCta', 'Compare Branches')
        : t('architectureReview.empty.cta', 'Run Architecture Review')

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card px-4 py-8 text-center">
      <Icon className="size-6 text-muted-foreground" />
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Button type="button" variant="default" size="sm" disabled={!canRefresh} onClick={onRefresh}>
        <RefreshCw className="size-3.5" />
        <span>{cta}</span>
      </Button>
    </div>
  )
}
