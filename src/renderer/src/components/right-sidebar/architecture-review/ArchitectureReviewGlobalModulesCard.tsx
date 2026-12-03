import React, { useMemo, useState } from 'react'
import { Boxes } from 'lucide-react'
import type { ArchitectureReviewGlobalScan } from '../../../../../shared/architecture-review/architecture-review-types'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

type ArchitectureReviewGlobalModulesCardProps = {
  globalScan: ArchitectureReviewGlobalScan
  onOpenFile: (relativePath: string, line?: number) => void
}

export function ArchitectureReviewGlobalModulesCard({
  globalScan,
  onOpenFile
}: ArchitectureReviewGlobalModulesCardProps): React.JSX.Element | null {
  const t = useTranslate()
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null)
  const [prevScan, setPrevScan] = useState(globalScan)

  if (prevScan !== globalScan) {
    setPrevScan(globalScan)
    setSelectedModuleId(null)
  }

  const selectedModule = useMemo(
    () => globalScan.modules.find((mod) => mod.id === selectedModuleId) ?? null,
    [globalScan.modules, selectedModuleId]
  )

  const highlightedModules = useMemo(() => {
    if (!selectedModule) {
      return null
    }
    return new Set<string>([
      selectedModule.id,
      ...selectedModule.upstreamModules,
      ...selectedModule.downstreamModules
    ])
  }, [selectedModule])

  if (globalScan.modules.length === 0) {
    return null
  }

  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Boxes className="size-3.5" />
          {t('architectureReview.globalScan.modulesTitle', 'Module Architecture')}
        </span>
        <span className="text-2xs text-muted-foreground tabular-nums">
          {globalScan.modules.length}/{globalScan.totalModules}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {globalScan.modules.map((mod) => {
          const isSelected = selectedModuleId === mod.id
          const isDimmed = highlightedModules && !highlightedModules.has(mod.id)
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelectedModuleId((prev) => (prev === mod.id ? null : mod.id))}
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
                {t('architectureReview.globalScan.fanInOut', 'in {{in}} · out {{out}}', {
                  in: mod.fanIn,
                  out: mod.fanOut
                })}
              </span>
            </button>
          )
        })}
      </div>

      {selectedModule && (
        <div className="mt-2.5 flex flex-col gap-2 rounded-md border border-border bg-background p-2.5">
          {selectedModule.upstreamModules.length > 0 && (
            <div>
              <div className="mb-1 text-2xs font-medium text-muted-foreground">
                {t('architectureReview.globalScan.upstreamModules', 'Depends on')}
              </div>
              <div className="flex flex-wrap gap-1">
                {selectedModule.upstreamModules.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedModuleId(id)}
                    className="rounded border border-border px-1.5 py-0.5 font-mono text-2xs text-foreground hover:bg-accent"
                  >
                    {id}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedModule.downstreamModules.length > 0 && (
            <div>
              <div className="mb-1 text-2xs font-medium text-muted-foreground">
                {t('architectureReview.globalScan.downstreamModules', 'Used by')}
              </div>
              <div className="flex flex-wrap gap-1">
                {selectedModule.downstreamModules.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedModuleId(id)}
                    className="rounded border border-border px-1.5 py-0.5 font-mono text-2xs text-foreground hover:bg-accent"
                  >
                    {id}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedModule.keyFiles.length > 0 && (
            <div>
              <div className="mb-1 text-2xs font-medium text-muted-foreground">
                {t('architectureReview.globalScan.keyFiles', 'Key files')}
              </div>
              <div className="divide-y divide-border/60 rounded border border-border/60">
                {selectedModule.keyFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => onOpenFile(file.path)}
                    className="flex w-full items-center justify-between gap-2 px-2 py-1 text-left hover:bg-accent"
                  >
                    <span className="min-w-0 truncate font-mono text-2xs text-foreground">
                      {file.path}
                    </span>
                    <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                      {t('architectureReview.globalScan.fileMetric', '{{lines}}L · in {{fanIn}}', {
                        lines: file.lines,
                        fanIn: file.fanIn
                      })}
                    </span>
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
