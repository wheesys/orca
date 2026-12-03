import React from 'react'
import { AlertTriangle, Compass, FileCode2, Flame } from 'lucide-react'
import type { ArchitectureReviewGlobalScan } from '../../../../../shared/architecture-review/architecture-review-types'
import { Badge } from '@/components/ui/badge'
import { useTranslate } from '@/i18n/use-translate'
import { hotspotReasonLabel } from './architecture-review-labels'
import { ArchitectureReviewGlobalModulesCard } from './ArchitectureReviewGlobalModulesCard'

type ArchitectureReviewGlobalSectionProps = {
  globalScan: ArchitectureReviewGlobalScan
  onOpenFile: (relativePath: string, line?: number) => void
}

function formatLineCount(lines: number): string {
  return lines >= 10_000 ? `${(lines / 1000).toFixed(1)}k` : String(lines)
}

export function ArchitectureReviewGlobalSection({
  globalScan,
  onOpenFile
}: ArchitectureReviewGlobalSectionProps): React.JSX.Element {
  const t = useTranslate()

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border border-border bg-card p-3">
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-md border border-border/60 bg-background px-2 py-1.5">
            <div className="text-xs font-semibold text-foreground tabular-nums">
              {globalScan.scannedCodeFiles}
            </div>
            <div className="text-2xs text-muted-foreground">
              {t('architectureReview.globalScan.statsFiles', 'Files')}
            </div>
          </div>
          <div className="rounded-md border border-border/60 bg-background px-2 py-1.5">
            <div className="text-xs font-semibold text-foreground tabular-nums">
              {globalScan.totalModules}
            </div>
            <div className="text-2xs text-muted-foreground">
              {t('architectureReview.globalScan.statsModules', 'Modules')}
            </div>
          </div>
          <div className="rounded-md border border-border/60 bg-background px-2 py-1.5">
            <div className="text-xs font-semibold text-foreground tabular-nums">
              {formatLineCount(globalScan.totalLines)}
            </div>
            <div className="text-2xs text-muted-foreground">
              {t('architectureReview.globalScan.statsLines', 'Lines')}
            </div>
          </div>
          <div className="rounded-md border border-border/60 bg-background px-2 py-1.5">
            <div className="text-xs font-semibold text-foreground tabular-nums">
              {globalScan.cycles.length}
            </div>
            <div className="text-2xs text-muted-foreground">
              {t('architectureReview.globalScan.statsCycles', 'Cycles')}
            </div>
          </div>
        </div>
        {globalScan.truncated && (
          <p className="mt-2 text-2xs text-muted-foreground">
            {t(
              'architectureReview.globalScan.sampledHint',
              'Evenly sampled {{scanned}} code files out of {{total}} repository files.',
              { scanned: globalScan.scannedCodeFiles, total: globalScan.totalFiles }
            )}
          </p>
        )}
      </div>

      <ArchitectureReviewGlobalModulesCard globalScan={globalScan} onOpenFile={onOpenFile} />

      {globalScan.cycles.length > 0 && (
        <div className="rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              <AlertTriangle className="size-3.5" />
              {t('architectureReview.globalScan.cyclesTitle', 'Circular Dependencies')}
            </span>
            <Badge variant="destructive">{globalScan.cycles.length}</Badge>
          </div>
          <div className="divide-y divide-border/60">
            {globalScan.cycles.map((cycle) => {
              const chain = cycle.join(' -> ')
              return (
                <div key={chain} className="px-3 py-2 font-mono text-2xs text-foreground">
                  {chain}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {globalScan.hotspots.length > 0 && (
        <div className="rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Flame className="size-3.5" />
              {t('architectureReview.globalScan.hotspotsTitle', 'Architectural Hotspots')}
            </span>
            <span className="text-2xs text-muted-foreground tabular-nums">
              {globalScan.hotspots.length}
            </span>
          </div>
          <div className="divide-y divide-border/60">
            {globalScan.hotspots.map((hotspot) => (
              <button
                key={hotspot.path}
                type="button"
                onClick={() => onOpenFile(hotspot.path)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-accent"
              >
                <span className="min-w-0 truncate font-mono text-xs text-foreground">
                  {hotspot.path}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                    {t(
                      'architectureReview.globalScan.hotspotMetric',
                      '{{lines}}L · {{fanIn}}/{{fanOut}}',
                      { lines: hotspot.lines, fanIn: hotspot.fanIn, fanOut: hotspot.fanOut }
                    )}
                  </span>
                  <Badge variant={hotspot.reason === 'high-coupling' ? 'secondary' : 'outline'}>
                    {hotspotReasonLabel(t, hotspot.reason)}
                  </Badge>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {(globalScan.entrypoints.length > 0 || globalScan.manifests.length > 0) && (
        <div className="rounded-lg border border-border bg-card p-3">
          {globalScan.entrypoints.length > 0 && (
            <div className="mb-2.5 last:mb-0">
              <div className="mb-1.5 flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Compass className="size-3.5" />
                {t('architectureReview.globalScan.entrypointsTitle', 'Entrypoints')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {globalScan.entrypoints.map((entryPath) => (
                  <button
                    key={entryPath}
                    type="button"
                    onClick={() => onOpenFile(entryPath)}
                    className="rounded border border-border bg-background px-2 py-1 font-mono text-2xs text-foreground hover:bg-accent"
                  >
                    {entryPath}
                  </button>
                ))}
              </div>
            </div>
          )}

          {globalScan.manifests.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                <FileCode2 className="size-3.5" />
                {t('architectureReview.globalScan.manifestsTitle', 'Manifests')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {globalScan.manifests.map((manifestPath) => (
                  <button
                    key={manifestPath}
                    type="button"
                    onClick={() => onOpenFile(manifestPath)}
                    className="rounded border border-border bg-background px-2 py-1 font-mono text-2xs text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {manifestPath}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
