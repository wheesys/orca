import React, { useEffect, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { searchRuntimeRepoBaseRefs } from '@/runtime/source-control/references/runtime-repo-client'
import { isRuntimeRepoRefSearchQueryWithinLimit } from '@/runtime/source-control/references/runtime-repo-search-bounds'
import { findRepoForHost } from '@/store/repos/repo-host-identity'
import { useAppStateValue, useAppStateViewActive } from '@/store/retained-views/app-state-view'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { branchRefLabel, branchRefLabels } from '../../../../../shared/git/refs/branch-ref-label'

type ArchitectureReviewBranchPickerProps = {
  repoId: string
  selectedRef?: string
  onSelect: (branchName: string) => void
}

export function ArchitectureReviewBranchPicker({
  repoId,
  selectedRef,
  onSelect
}: ArchitectureReviewBranchPickerProps): React.JSX.Element {
  const t = useTranslate()
  const viewActive = useAppStateViewActive()
  const ownerHostId = useAppStateValue((state) => {
    const repo = findRepoForHost(state.repos, repoId, { settings: state.settings })
    return repo ? getRepoExecutionHostId(repo) : null
  })
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  // Radix scroll-lock cancels list wheel events; scroll manually so branch lists remain scrollable.
  useEffect(() => {
    const el = listRef.current
    if (!el) {
      return
    }
    const onWheel = (event: WheelEvent): void => {
      if (el.scrollHeight <= el.clientHeight) {
        return
      }
      event.preventDefault()
      el.scrollTop += event.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [results.length])

  useEffect(() => {
    if (!viewActive || !ownerHostId) {
      return
    }
    const trimmed = query.trim()
    if (!isRuntimeRepoRefSearchQueryWithinLimit(trimmed)) {
      setResults([])
      setLoading(false)
      return
    }
    let stale = false
    setLoading(true)
    const timer = window.setTimeout(
      () => {
        void searchRuntimeRepoBaseRefs(ownerHostId, repoId, trimmed, 50)
          .then((refs) => {
            if (!stale) {
              setResults(refs)
            }
          })
          .catch(() => {
            if (!stale) {
              setResults([])
            }
          })
          .finally(() => {
            if (!stale) {
              setLoading(false)
            }
          })
      },
      trimmed.length === 0 ? 0 : 160
    )
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [ownerHostId, query, repoId, viewActive])

  const labels = branchRefLabels(results)
  const normalizedSelected = selectedRef ? branchRefLabel(selectedRef) : undefined

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('architectureReview.branchCompare.searchPlaceholder', 'Filter branches...')}
      />

      {loading ? (
        <div className="flex items-center gap-1.5 px-1 py-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          <span>
            {t('architectureReview.branchCompare.loadingBranches', 'Loading branches...')}
          </span>
        </div>
      ) : results.length > 0 ? (
        <div
          ref={listRef}
          className="max-h-56 overflow-y-auto overflow-x-hidden rounded-md border border-border/60 scrollbar-sleek"
        >
          <div className="p-1">
            {results.map((ref) => {
              const display = labels.get(ref) ?? branchRefLabel(ref)
              const shortValue = branchRefLabel(ref)
              const isSelected =
                selectedRef === ref ||
                selectedRef === shortValue ||
                normalizedSelected === shortValue
              return (
                <button
                  key={ref}
                  type="button"
                  onClick={() => onSelect(shortValue)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left font-mono text-xs transition-colors hover:bg-accent',
                    isSelected ? 'bg-accent text-foreground' : 'text-foreground'
                  )}
                >
                  <span className="min-w-0 truncate">{display}</span>
                  {isSelected && <Check className="size-3.5 shrink-0 text-foreground" />}
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <p className="px-1 py-2 text-xs text-muted-foreground">
          {t('architectureReview.branchCompare.noBranches', 'No matching branches found.')}
        </p>
      )}
    </div>
  )
}
