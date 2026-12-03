import React, { useState } from 'react'
import { GitBranch, Network, RefreshCw, X } from 'lucide-react'
import { BaseRefPicker } from '@/components/source-control/BaseRefPicker'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { ArchitectureReviewMode } from './architecture-review-store'

type ArchitectureReviewPanelHeaderProps = {
  repoId: string | null
  mode: ArchitectureReviewMode
  activeBaseLabel: string
  currentBaseRef?: string
  isLoading: boolean
  canRefresh: boolean
  onChangeMode: (mode: ArchitectureReviewMode) => void
  onSelectBaseRef: (ref: string | undefined) => void
  onRefresh: () => void
  onCancel: () => void
}

export function ArchitectureReviewPanelHeader({
  repoId,
  mode,
  activeBaseLabel,
  currentBaseRef,
  isLoading,
  canRefresh,
  onChangeMode,
  onSelectBaseRef,
  onRefresh,
  onCancel
}: ArchitectureReviewPanelHeaderProps): React.JSX.Element {
  const t = useTranslate()
  const [basePickerOpen, setBasePickerOpen] = useState(false)

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Network className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-xs font-medium text-foreground">
            {t('architectureReview.header.title', 'Architecture Review')}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {mode === 'workspace' && repoId && (
            <Popover open={basePickerOpen} onOpenChange={setBasePickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="toolbar"
                  title={t('architectureReview.baseRef.tooltip', 'Compare against base ref')}
                >
                  <GitBranch className="size-3 shrink-0" />
                  <span className="max-w-20 truncate font-mono text-2xs">{activeBaseLabel}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72">
                <BaseRefPicker
                  repoId={repoId}
                  currentBaseRef={currentBaseRef}
                  onSelect={(ref) => {
                    setBasePickerOpen(false)
                    onSelectBaseRef(ref)
                  }}
                  onUsePrimary={() => {
                    setBasePickerOpen(false)
                    onSelectBaseRef(undefined)
                  }}
                />
              </PopoverContent>
            </Popover>
          )}
          {isLoading ? (
            <Button type="button" variant="ghost-muted" size="toolbar" onClick={onCancel}>
              <X className="size-3.5" />
              <span>{t('architectureReview.cancel', 'Cancel')}</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="toolbar"
              disabled={!canRefresh}
              onClick={onRefresh}
            >
              <RefreshCw className="size-3.5" />
              <span>{t('architectureReview.refresh', 'Refresh')}</span>
            </Button>
          )}
        </div>
      </div>

      <div className="border-b border-border px-3 py-1.5">
        <div className="grid grid-cols-3 gap-1 rounded-md border border-border bg-background p-0.5">
          <button
            type="button"
            onClick={() => onChangeMode('workspace')}
            className={cn(
              'truncate rounded px-1.5 py-1 text-xs font-medium transition-colors',
              mode === 'workspace'
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('architectureReview.mode.workspace', 'Workspace')}
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('branches')}
            className={cn(
              'truncate rounded px-1.5 py-1 text-xs font-medium transition-colors',
              mode === 'branches'
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('architectureReview.mode.branches', 'Compare branches')}
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('global')}
            className={cn(
              'truncate rounded px-1.5 py-1 text-xs font-medium transition-colors',
              mode === 'global'
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('architectureReview.mode.global', 'Global scan')}
          </button>
        </div>
      </div>
    </>
  )
}
