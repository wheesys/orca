import React, { useState } from 'react'
import { ArrowLeftRight, GitBranch, GitCompare } from 'lucide-react'
import type { ArchitectureReviewBranchComparison } from '../../../../../shared/architecture-review/architecture-review-types'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { ArchitectureReviewBranchPicker } from './ArchitectureReviewBranchPicker'

type ArchitectureReviewBranchCompareBarProps = {
  repoId: string
  hostId: ExecutionHostId
  baseRef?: string
  targetRef?: string
  branchComparison?: ArchitectureReviewBranchComparison
  isLoading: boolean
  onChangeBranches: (baseRef: string | undefined, targetRef: string | undefined) => void
  onSwapBranches: () => void
  onCompare: () => void
}

export function ArchitectureReviewBranchCompareBar({
  repoId,
  hostId,
  baseRef,
  targetRef,
  branchComparison,
  isLoading,
  onChangeBranches,
  onSwapBranches,
  onCompare
}: ArchitectureReviewBranchCompareBarProps): React.JSX.Element {
  const t = useTranslate()
  const [baseOpen, setBaseOpen] = useState(false)
  const [targetOpen, setTargetOpen] = useState(false)

  const trimmedBase = baseRef?.trim()
  const trimmedTarget = targetRef?.trim()
  const sameBranch = Boolean(trimmedBase && trimmedTarget && trimmedBase === trimmedTarget)
  const canCompare = Boolean(trimmedBase && trimmedTarget && !sameBranch && !isLoading)

  return (
    <div className="flex flex-col gap-1.5 border-b border-border bg-background/60 px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Popover open={baseOpen} onOpenChange={setBaseOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="toolbar"
              title={t('architectureReview.branchCompare.baseLabel', 'Base branch')}
            >
              <GitBranch className="size-3 shrink-0" />
              <span className="max-w-24 truncate font-mono text-2xs">
                {trimmedBase || t('architectureReview.branchCompare.selectBase', 'Select base')}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72">
            <ArchitectureReviewBranchPicker
              repoId={repoId}
              hostId={hostId}
              selectedRef={trimmedBase}
              onSelect={(branch) => {
                setBaseOpen(false)
                onChangeBranches(branch, trimmedTarget)
              }}
            />
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          variant="ghost-muted"
          size="toolbar"
          onClick={onSwapBranches}
          disabled={!trimmedBase && !trimmedTarget}
          aria-label={t('architectureReview.branchCompare.swap', 'Swap branches')}
          title={t('architectureReview.branchCompare.swap', 'Swap branches')}
        >
          <ArrowLeftRight className="size-3" />
        </Button>

        <Popover open={targetOpen} onOpenChange={setTargetOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="toolbar"
              title={t('architectureReview.branchCompare.targetLabel', 'Target branch')}
            >
              <GitBranch className="size-3 shrink-0" />
              <span className="max-w-24 truncate font-mono text-2xs">
                {trimmedTarget ||
                  t('architectureReview.branchCompare.selectTarget', 'Select target')}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72">
            <ArchitectureReviewBranchPicker
              repoId={repoId}
              hostId={hostId}
              selectedRef={trimmedTarget}
              onSelect={(branch) => {
                setTargetOpen(false)
                onChangeBranches(trimmedBase, branch)
              }}
            />
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          variant="secondary"
          size="toolbar"
          disabled={!canCompare}
          onClick={onCompare}
        >
          <GitCompare className="size-3" />
          <span>{t('architectureReview.branchCompare.compare', 'Compare')}</span>
        </Button>
      </div>

      {sameBranch && (
        <p className="text-2xs text-muted-foreground">
          {t(
            'architectureReview.branchCompare.sameBranchHint',
            'Select two different branches to compare.'
          )}
        </p>
      )}

      {!sameBranch && branchComparison && (
        <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground tabular-nums">
          <span className="font-mono text-foreground">
            {branchComparison.targetRef}
            {branchComparison.targetIncludesUncommitted && (
              <span className="ml-1 font-sans text-muted-foreground">
                ({t('architectureReview.branchCompare.includesUncommitted', 'includes uncommitted')}
                )
              </span>
            )}
          </span>
          <span>→</span>
          <span className="font-mono">
            {branchComparison.baseRef}
            {branchComparison.baseIncludesUncommitted && (
              <span className="ml-1 font-sans text-muted-foreground">
                ({t('architectureReview.branchCompare.includesUncommitted', 'includes uncommitted')}
                )
              </span>
            )}
          </span>
          <span>
            {t(
              'architectureReview.branchCompare.divergence',
              '+{{ahead}} ahead / -{{behind}} behind',
              {
                ahead: branchComparison.aheadCount,
                behind: branchComparison.behindCount
              }
            )}
          </span>
        </div>
      )}
    </div>
  )
}
