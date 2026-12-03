import React from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'

type ArchitectureReviewCollapsibleCardProps = {
  icon: React.ReactNode
  title: string
  count: number
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}

export function ArchitectureReviewCollapsibleCard({
  icon,
  title,
  count,
  open,
  onToggle,
  children
}: ArchitectureReviewCollapsibleCardProps): React.JSX.Element {
  return (
    <div className="rounded-lg border border-border bg-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-accent/50"
      >
        <span className="flex min-w-0 items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
          {open ? (
            <ChevronDown className="size-3.5 shrink-0" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0" />
          )}
          {icon}
          <span className="truncate">{title}</span>
        </span>
        <span className="shrink-0 text-2xs text-muted-foreground tabular-nums">{count}</span>
      </button>
      {open && <div className="border-t border-border">{children}</div>}
    </div>
  )
}
