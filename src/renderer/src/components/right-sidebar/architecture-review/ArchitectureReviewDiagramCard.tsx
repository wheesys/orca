import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import {
  buildArchitectureImpactMap,
  buildFocusedFileMap
} from '../../../../../shared/architecture-review/architecture-review-map'
import type {
  ArchitectureReviewFileChange,
  ArchitectureReviewSnapshot
} from '../../../../../shared/architecture-review/architecture-review-types'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ArchitectureReviewFocusDiagram } from './ArchitectureReviewFocusDiagram'
import { ArchitectureReviewModulesDiagram } from './ArchitectureReviewModulesDiagram'

type ArchitectureReviewDiagramCardProps = {
  snapshot: ArchitectureReviewSnapshot
  focusedFile: string | null
  onClearFocus: () => void
  onOpenDiff: (change: ArchitectureReviewFileChange) => void
  onOpenFile: (relativePath: string, line?: number) => void
  onFocusFile: (filePath: string) => void
}

export function ArchitectureReviewDiagramCard({
  snapshot,
  focusedFile,
  onClearFocus,
  onOpenDiff,
  onOpenFile,
  onFocusFile
}: ArchitectureReviewDiagramCardProps): React.JSX.Element | null {
  const t = useTranslate()
  const [diagramOpen, setDiagramOpen] = useState(true)
  const [preferModules, setPreferModules] = useState(false)
  const [prevFocusedFile, setPrevFocusedFile] = useState(focusedFile)

  if (prevFocusedFile !== focusedFile) {
    setPrevFocusedFile(focusedFile)
    setPreferModules(false)
  }

  const showFocused = Boolean(focusedFile && !preferModules)
  const impactMap = useMemo(() => buildArchitectureImpactMap(snapshot), [snapshot])
  const focusMap = useMemo(
    () => (showFocused && focusedFile ? buildFocusedFileMap(snapshot, focusedFile) : null),
    [focusedFile, showFocused, snapshot]
  )

  if (!impactMap && !focusMap) {
    return null
  }

  const focusedBasename = focusedFile?.split('/').pop() ?? focusedFile

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-foreground transition-colors hover:text-foreground/80"
          onClick={() => setDiagramOpen((prev) => !prev)}
        >
          {diagramOpen ? (
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">
            {showFocused
              ? t('architectureReview.impact.focusDiagramTitle', 'File Focus: {{file}}', {
                  file: focusedBasename ?? ''
                })
              : t('architectureReview.impact.diagramTitle', 'Architecture Map')}
          </span>
        </button>

        {focusedFile && (
          <div className="flex shrink-0 items-center gap-1">
            <div className="flex rounded border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setPreferModules(true)}
                className={cn(
                  'rounded px-1.5 py-0.5 text-2xs transition-colors',
                  preferModules
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('architectureReview.impact.modeModules', 'Modules')}
              </button>
              <button
                type="button"
                onClick={() => setPreferModules(false)}
                className={cn(
                  'rounded px-1.5 py-0.5 text-2xs transition-colors',
                  !preferModules
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('architectureReview.impact.modeFocus', 'Focus')}
              </button>
            </div>
            <button
              type="button"
              onClick={onClearFocus}
              className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label={t('architectureReview.impact.clearFocus', 'Clear file focus')}
              title={t('architectureReview.impact.clearFocus', 'Clear file focus')}
            >
              <X className="size-3" />
            </button>
          </div>
        )}
      </div>

      {diagramOpen && showFocused && focusMap && (
        <ArchitectureReviewFocusDiagram
          focusMap={focusMap}
          onOpenDiff={onOpenDiff}
          onOpenFile={onOpenFile}
        />
      )}

      {diagramOpen && !showFocused && impactMap && (
        <ArchitectureReviewModulesDiagram
          impactMap={impactMap}
          onOpenDiff={onOpenDiff}
          onOpenFile={onOpenFile}
          onFocusFile={onFocusFile}
        />
      )}
    </div>
  )
}
