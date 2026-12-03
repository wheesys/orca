import React, { useMemo, useState } from 'react'
import { ArrowDown, ArrowUpRight, Crosshair } from 'lucide-react'
import type { ArchitectureMapData } from '../../../../../shared/architecture-review/architecture-review-map'
import type { ArchitectureReviewFileChange } from '../../../../../shared/architecture-review/architecture-review-types'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { fileStatusLabel } from './architecture-review-labels'

type SelectedModule = { tier: 'upstream' | 'changed' | 'downstream'; id: string } | null

type ArchitectureReviewModulesDiagramProps = {
  impactMap: ArchitectureMapData
  onOpenDiff: (change: ArchitectureReviewFileChange) => void
  onOpenFile: (relativePath: string, line?: number) => void
  onFocusFile: (filePath: string) => void
}

function ModulesTierConnector({ count }: { count: number }): React.JSX.Element {
  return (
    <div className="flex items-center justify-center gap-1.5 py-0.5 text-muted-foreground">
      <span className="h-px flex-1 bg-border/70" />
      <span className="inline-flex items-center gap-1 text-2xs tabular-nums">
        <ArrowDown className="size-3" />
        {count}
      </span>
      <span className="h-px flex-1 bg-border/70" />
    </div>
  )
}

function computeHighlightedSets(
  impactMap: ArchitectureMapData,
  selected: SelectedModule
): {
  changedIds: Set<string> | null
  upstreamIds: Set<string> | null
  downstreamIds: Set<string> | null
} {
  if (!selected) {
    return { changedIds: null, upstreamIds: null, downstreamIds: null }
  }
  const changedIds = new Set(
    impactMap.changedModules
      .filter((m) =>
        selected.tier === 'changed'
          ? m.id === selected.id
          : selected.tier === 'upstream'
            ? m.upstreamModules.includes(selected.id)
            : m.downstreamModules.includes(selected.id)
      )
      .map((m) => m.id)
  )
  const upstreamIds = new Set<string>(selected.tier === 'upstream' ? [selected.id] : [])
  const downstreamIds = new Set<string>(selected.tier === 'downstream' ? [selected.id] : [])
  for (const mod of impactMap.changedModules) {
    if (!changedIds.has(mod.id)) {
      continue
    }
    mod.upstreamModules.forEach((id) => upstreamIds.add(id))
    mod.downstreamModules.forEach((id) => downstreamIds.add(id))
  }
  return { changedIds, upstreamIds, downstreamIds }
}

export function ArchitectureReviewModulesDiagram({
  impactMap,
  onOpenDiff,
  onOpenFile,
  onFocusFile
}: ArchitectureReviewModulesDiagramProps): React.JSX.Element {
  const t = useTranslate()
  const [selectedModule, setSelectedModule] = useState<SelectedModule>(null)
  const [prevMap, setPrevMap] = useState(impactMap)

  if (prevMap !== impactMap) {
    setPrevMap(impactMap)
    setSelectedModule(null)
  }

  const {
    changedIds: activeChangedIds,
    upstreamIds: activeUpstreamIds,
    downstreamIds: activeDownstreamIds
  } = useMemo(() => computeHighlightedSets(impactMap, selectedModule), [impactMap, selectedModule])

  const selectedChangedNode =
    selectedModule?.tier === 'changed'
      ? (impactMap.changedModules.find((m) => m.id === selectedModule.id) ?? null)
      : null

  const toggleModule = (tier: 'upstream' | 'changed' | 'downstream', id: string) => {
    setSelectedModule((prev) => (prev?.tier === tier && prev.id === id ? null : { tier, id }))
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border p-3">
      {impactMap.upstreamModules.length > 0 && (
        <>
          <div>
            <div className="mb-1.5 text-2xs font-medium text-muted-foreground">
              {t('architectureReview.impact.diagramUpstream', 'Upstream Modules')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {impactMap.upstreamModules.map((mod) => {
                const isSelected =
                  selectedModule?.tier === 'upstream' && selectedModule.id === mod.id
                const isDimmed = activeUpstreamIds && !activeUpstreamIds.has(mod.id)
                return (
                  <div
                    key={mod.id}
                    className={cn(
                      'inline-flex items-center rounded border transition-all',
                      isSelected
                        ? 'border-foreground/40 bg-accent text-foreground'
                        : 'border-border bg-background text-foreground',
                      isDimmed && 'opacity-45'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleModule('upstream', mod.id)}
                      className="px-2 py-1 text-left font-mono text-2xs hover:bg-accent"
                    >
                      {mod.id}
                    </button>
                    {mod.samplePath && (
                      <button
                        type="button"
                        onClick={() => onOpenFile(mod.samplePath!)}
                        title={mod.samplePath}
                        className="border-l border-border/70 px-1.5 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <ArrowUpRight className="size-2.5" />
                      </button>
                    )}
                  </div>
                )
              })}
              {impactMap.hiddenUpstreamCount > 0 && (
                <span className="inline-flex items-center rounded px-1.5 py-1 text-2xs text-muted-foreground tabular-nums">
                  {t('architectureReview.impact.moreCount', '+{{count}} more', {
                    count: impactMap.hiddenUpstreamCount
                  })}
                </span>
              )}
            </div>
          </div>
          <ModulesTierConnector count={impactMap.totalUpstreamEdges} />
        </>
      )}

      <div>
        <div className="mb-1.5 text-2xs font-medium text-muted-foreground">
          {t('architectureReview.impact.diagramChanged', 'Changed Modules')}
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {impactMap.changedModules.map((mod) => {
            const isSelected = selectedModule?.tier === 'changed' && selectedModule.id === mod.id
            const isDimmed = activeChangedIds && !activeChangedIds.has(mod.id)
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => toggleModule('changed', mod.id)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-all',
                  isSelected
                    ? 'border-foreground/50 bg-accent'
                    : 'border-border bg-background hover:bg-accent',
                  isDimmed && 'opacity-45'
                )}
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-medium text-foreground">
                    {mod.id}
                  </div>
                  <div className="text-2xs text-muted-foreground tabular-nums">
                    {t('architectureReview.impact.filesCount', '{{count}} files', {
                      count: mod.fileCount
                    })}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                  +{mod.additions}/-{mod.deletions}
                </span>
              </button>
            )
          })}
        </div>
        {impactMap.hiddenChangedCount > 0 && (
          <div className="mt-1 text-right text-2xs text-muted-foreground tabular-nums">
            {t('architectureReview.impact.moreCount', '+{{count}} more', {
              count: impactMap.hiddenChangedCount
            })}
          </div>
        )}

        {selectedChangedNode && (
          <div className="mt-2 divide-y divide-border/60 rounded-md border border-border bg-background">
            {selectedChangedNode.files.map((file) => (
              <div
                key={file.path}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5"
              >
                <button
                  type="button"
                  onClick={() => onOpenDiff(file)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left hover:underline"
                >
                  <span className="shrink-0 text-2xs text-muted-foreground">
                    {fileStatusLabel(t, file.status)}
                  </span>
                  <span className="min-w-0 truncate font-mono text-2xs text-foreground">
                    {file.path}
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                    +{file.additions}/-{file.deletions}
                  </span>
                  <button
                    type="button"
                    onClick={() => onFocusFile(file.path)}
                    title={t(
                      'architectureReview.impact.focusFile',
                      'Focus dependency graph on this file'
                    )}
                    className="inline-flex size-4 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <Crosshair className="size-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {impactMap.downstreamModules.length > 0 && (
        <>
          <ModulesTierConnector count={impactMap.totalDownstreamRefs} />
          <div>
            <div className="mb-1.5 text-2xs font-medium text-muted-foreground">
              {t('architectureReview.impact.diagramDownstream', 'Downstream Modules')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {impactMap.downstreamModules.map((mod) => {
                const isSelected =
                  selectedModule?.tier === 'downstream' && selectedModule.id === mod.id
                const isDimmed = activeDownstreamIds && !activeDownstreamIds.has(mod.id)
                return (
                  <div
                    key={mod.id}
                    className={cn(
                      'inline-flex items-center rounded border transition-all',
                      isSelected
                        ? 'border-foreground/40 bg-accent text-foreground'
                        : 'border-border bg-background text-foreground',
                      isDimmed && 'opacity-45'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleModule('downstream', mod.id)}
                      className="flex items-center gap-1.5 px-2 py-1 text-left"
                    >
                      <span className="font-mono text-2xs">{mod.id}</span>
                      <span className="text-2xs text-muted-foreground tabular-nums">
                        {t('architectureReview.impact.refsCount', '{{count}} refs', {
                          count: mod.refCount
                        })}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFile(mod.topRef.file, mod.topRef.line)}
                      title={`${mod.topRef.file}:${mod.topRef.line}`}
                      className="border-l border-border/70 px-1.5 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <ArrowUpRight className="size-2.5" />
                    </button>
                  </div>
                )
              })}
              {impactMap.hiddenDownstreamCount > 0 && (
                <span className="inline-flex items-center rounded px-1.5 py-1 text-2xs text-muted-foreground tabular-nums">
                  {t('architectureReview.impact.moreCount', '+{{count}} more', {
                    count: impactMap.hiddenDownstreamCount
                  })}
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
