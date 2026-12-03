import React from 'react'
import { ArrowDown, ArrowUpRight } from 'lucide-react'
import type { FocusedFileMapData } from '../../../../../shared/architecture-review/architecture-review-map'
import { shortPathLabel } from '../../../../../shared/architecture-review/architecture-review-mermaid'
import type { ArchitectureReviewFileChange } from '../../../../../shared/architecture-review/architecture-review-types'
import { useTranslate } from '@/i18n/use-translate'
import { fileStatusLabel } from './architecture-review-labels'

type ArchitectureReviewFocusDiagramProps = {
  focusMap: FocusedFileMapData
  onOpenDiff: (change: ArchitectureReviewFileChange) => void
  onOpenFile: (relativePath: string, line?: number) => void
}

function FocusTierConnector(): React.JSX.Element {
  return (
    <div className="flex items-center justify-center py-0.5 text-muted-foreground">
      <span className="h-px flex-1 bg-border/70" />
      <ArrowDown className="mx-2 size-3" />
      <span className="h-px flex-1 bg-border/70" />
    </div>
  )
}

export function ArchitectureReviewFocusDiagram({
  focusMap,
  onOpenDiff,
  onOpenFile
}: ArchitectureReviewFocusDiagramProps): React.JSX.Element {
  const t = useTranslate()

  return (
    <div className="flex flex-col gap-2 border-t border-border p-3">
      <div>
        <div className="mb-1.5 text-2xs font-medium text-muted-foreground">
          {t('architectureReview.impact.diagramUpstream', 'Upstream Modules')}
        </div>
        {focusMap.upstream.length === 0 ? (
          <p className="text-2xs text-muted-foreground">
            {t('architectureReview.impact.noUpstream', 'No upstream imports detected.')}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {focusMap.upstream.map((item) =>
              item.resolvedPath ? (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onOpenFile(item.resolvedPath!)}
                  title={item.label}
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 font-mono text-2xs text-foreground transition-colors hover:bg-accent"
                >
                  <span>{shortPathLabel(item.label)}</span>
                  <ArrowUpRight className="size-2.5 text-muted-foreground" />
                </button>
              ) : (
                <span
                  key={item.label}
                  title={item.label}
                  className="inline-flex items-center rounded border border-border/70 bg-background px-2 py-1 font-mono text-2xs text-muted-foreground"
                >
                  {shortPathLabel(item.label)}
                </span>
              )
            )}
            {focusMap.hiddenUpstreamCount > 0 && (
              <span className="inline-flex items-center rounded px-1.5 py-1 text-2xs text-muted-foreground tabular-nums">
                {t('architectureReview.impact.moreCount', '+{{count}} more', {
                  count: focusMap.hiddenUpstreamCount
                })}
              </span>
            )}
          </div>
        )}
      </div>

      <FocusTierConnector />

      <button
        type="button"
        onClick={() => onOpenDiff(focusMap.focused)}
        className="flex items-center justify-between gap-2 rounded-md border border-foreground/30 bg-accent px-3 py-2 text-left transition-colors hover:bg-accent/80"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded border border-border bg-background px-1.5 py-0.5 text-2xs font-medium text-foreground">
            {fileStatusLabel(t, focusMap.focused.status)}
          </span>
          <span className="min-w-0 truncate font-mono text-xs font-medium text-foreground">
            {focusMap.focused.path}
          </span>
        </div>
        <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
          +{focusMap.focused.additions}/-{focusMap.focused.deletions}
        </span>
      </button>

      <FocusTierConnector />

      <div>
        <div className="mb-1.5 text-2xs font-medium text-muted-foreground">
          {t('architectureReview.impact.diagramDownstream', 'Downstream Modules')}
        </div>
        {focusMap.downstream.length === 0 ? (
          <p className="text-2xs text-muted-foreground">
            {t(
              'architectureReview.impact.noDownstream',
              'No downstream callers or references matched.'
            )}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {focusMap.downstream.map((item) => (
              <button
                key={`${item.file}:${item.line}`}
                type="button"
                onClick={() => onOpenFile(item.file, item.line)}
                title={item.matchedText}
                className="inline-flex items-center gap-1.5 rounded border border-border bg-background px-2 py-1 font-mono text-2xs text-foreground transition-colors hover:bg-accent"
              >
                <span>{shortPathLabel(item.file)}</span>
                <span className="text-muted-foreground tabular-nums">L{item.line}</span>
              </button>
            ))}
            {focusMap.hiddenDownstreamCount > 0 && (
              <span className="inline-flex items-center rounded px-1.5 py-1 text-2xs text-muted-foreground tabular-nums">
                {t('architectureReview.impact.moreCount', '+{{count}} more', {
                  count: focusMap.hiddenDownstreamCount
                })}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
