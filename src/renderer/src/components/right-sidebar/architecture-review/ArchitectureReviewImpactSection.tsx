import React, { useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Crosshair, FileDiff } from 'lucide-react'
import type {
  ArchitectureReviewFileChange,
  ArchitectureReviewImpactNote,
  ArchitectureReviewRiskLevel,
  ArchitectureReviewSnapshot
} from '../../../../../shared/architecture-review/architecture-review-types'
import { Badge } from '@/components/ui/badge'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ArchitectureReviewDiagramCard } from './ArchitectureReviewDiagramCard'
import { fileStatusLabel, riskLabel } from './architecture-review-labels'

type ArchitectureReviewImpactSectionProps = {
  snapshot: ArchitectureReviewSnapshot
  impactNotes: readonly ArchitectureReviewImpactNote[]
  onOpenDiff: (change: ArchitectureReviewFileChange) => void
  onOpenFile: (relativePath: string, line?: number) => void
}

const RISK_BADGE_VARIANT: Record<
  ArchitectureReviewRiskLevel,
  'destructive' | 'secondary' | 'outline'
> = {
  high: 'destructive',
  medium: 'secondary',
  low: 'outline'
}

export function ArchitectureReviewImpactSection({
  snapshot,
  impactNotes,
  onOpenDiff,
  onOpenFile
}: ArchitectureReviewImpactSectionProps): React.JSX.Element {
  const t = useTranslate()
  const [focusedFile, setFocusedFile] = useState<string | null>(null)
  const [prevSnapshot, setPrevSnapshot] = useState(snapshot)

  if (prevSnapshot !== snapshot) {
    setPrevSnapshot(snapshot)
    if (focusedFile && !snapshot.changedFiles.some((changed) => changed.path === focusedFile)) {
      setFocusedFile(null)
    }
  }

  const noteByFile = useMemo(() => {
    const map = new Map<string, ArchitectureReviewImpactNote>()
    for (const note of impactNotes) {
      map.set(note.file, note)
    }
    return map
  }, [impactNotes])

  const uniqueUpstream = useMemo(() => {
    const seen = new Map<string, { label: string; resolvedPath?: string; count: number }>()
    for (const edge of snapshot.upstreamEdges) {
      const key = edge.resolvedPath ?? edge.target
      const existing = seen.get(key)
      if (existing) {
        existing.count += 1
      } else {
        seen.set(key, { label: key, resolvedPath: edge.resolvedPath, count: 1 })
      }
    }
    return Array.from(seen.values())
  }, [snapshot.upstreamEdges])

  const downstreamByFile = useMemo(() => {
    const grouped = new Map<string, typeof snapshot.downstreamRefs>()
    for (const ref of snapshot.downstreamRefs) {
      const list = grouped.get(ref.referencedByFile)
      if (list) {
        list.push(ref)
      } else {
        grouped.set(ref.referencedByFile, [ref])
      }
    }
    return Array.from(grouped.entries())
  }, [snapshot.downstreamRefs])

  return (
    <div className="flex flex-col gap-3">
      <ArchitectureReviewDiagramCard
        snapshot={snapshot}
        focusedFile={focusedFile}
        onClearFocus={() => setFocusedFile(null)}
        onOpenDiff={onOpenDiff}
        onOpenFile={onOpenFile}
        onFocusFile={setFocusedFile}
      />

      <div className="rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            <FileDiff className="size-3.5" />
            {t('architectureReview.impact.changedFiles', 'Changed files')}
          </span>
          <span className="text-2xs text-muted-foreground tabular-nums">
            {snapshot.changedFiles.length}
          </span>
        </div>
        <div className="divide-y divide-border/60">
          {snapshot.changedFiles.map((file) => {
            const note = noteByFile.get(file.path)
            const isFocused = focusedFile === file.path
            return (
              <div
                key={file.path}
                data-current={isFocused ? 'true' : undefined}
                className={cn(
                  'flex items-start gap-1 px-3 py-2 transition-colors hover:bg-accent',
                  isFocused && 'bg-accent'
                )}
              >
                <button
                  type="button"
                  onClick={() => onOpenDiff(file)}
                  className="flex min-w-0 flex-1 flex-col gap-1 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-mono text-xs text-foreground">
                      {file.path}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5 text-2xs tabular-nums">
                      <span className="text-muted-foreground">
                        {fileStatusLabel(t, file.status)}
                      </span>
                      <span className="text-muted-foreground">
                        +{file.additions}/-{file.deletions}
                      </span>
                      {note && (
                        <Badge variant={RISK_BADGE_VARIANT[note.risk]}>
                          {riskLabel(t, note.risk)}
                        </Badge>
                      )}
                    </div>
                  </div>
                  {note && <p className="text-xs text-muted-foreground">{note.reason}</p>}
                </button>
                <button
                  type="button"
                  onClick={() => setFocusedFile(isFocused ? null : file.path)}
                  className={cn(
                    'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded transition-colors',
                    isFocused
                      ? 'bg-foreground/10 text-foreground'
                      : 'text-muted-foreground hover:bg-foreground/10 hover:text-foreground'
                  )}
                  aria-label={t(
                    'architectureReview.impact.focusFile',
                    'Focus dependency graph on this file'
                  )}
                  title={t(
                    'architectureReview.impact.focusFile',
                    'Focus dependency graph on this file'
                  )}
                >
                  <Crosshair className="size-3" />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            <ArrowUpRight className="size-3.5" />
            {t('architectureReview.impact.upstream', 'Upstream dependencies')}
          </span>
          <span className="text-2xs text-muted-foreground tabular-nums">
            {uniqueUpstream.length}
          </span>
        </div>
        {uniqueUpstream.length === 0 ? (
          <p className="px-3 py-2.5 text-xs text-muted-foreground">
            {t('architectureReview.impact.noUpstream', 'No upstream imports detected.')}
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {uniqueUpstream.map((item) => {
              const note = noteByFile.get(item.label)
              return (
                <div key={item.label} className="px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    {item.resolvedPath ? (
                      <button
                        type="button"
                        onClick={() => onOpenFile(item.resolvedPath!)}
                        className="min-w-0 truncate text-left font-mono text-xs text-foreground hover:underline"
                      >
                        {item.label}
                      </button>
                    ) : (
                      <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
                        {item.label}
                      </span>
                    )}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {note && (
                        <Badge variant={RISK_BADGE_VARIANT[note.risk]}>
                          {riskLabel(t, note.risk)}
                        </Badge>
                      )}
                      <span className="text-2xs text-muted-foreground tabular-nums">
                        {item.count}
                      </span>
                    </div>
                  </div>
                  {note && <p className="mt-1 text-xs text-muted-foreground">{note.reason}</p>}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            <ArrowDownRight className="size-3.5" />
            {t('architectureReview.impact.downstream', 'Downstream affected')}
          </span>
          <span className="text-2xs text-muted-foreground tabular-nums">
            {downstreamByFile.length}
          </span>
        </div>
        {downstreamByFile.length === 0 ? (
          <p className="px-3 py-2.5 text-xs text-muted-foreground">
            {t(
              'architectureReview.impact.noDownstream',
              'No downstream callers or references matched.'
            )}
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {downstreamByFile.map(([refFile, refs]) => {
              const note = noteByFile.get(refFile)
              return (
                <div key={refFile} className="px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenFile(refFile, refs[0]?.line)}
                      className="min-w-0 truncate text-left font-mono text-xs font-medium text-foreground hover:underline"
                    >
                      {refFile}
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {note && (
                        <Badge variant={RISK_BADGE_VARIANT[note.risk]}>
                          {riskLabel(t, note.risk)}
                        </Badge>
                      )}
                      <span className="text-2xs text-muted-foreground tabular-nums">
                        {refs.length}
                      </span>
                    </div>
                  </div>
                  {note && <p className="mt-1 text-xs text-muted-foreground">{note.reason}</p>}
                  <div className="mt-1.5 flex flex-col gap-1">
                    {refs.slice(0, 4).map((ref) => (
                      <button
                        key={`${ref.line}:${ref.symbolOrPath}`}
                        type="button"
                        onClick={() => onOpenFile(ref.referencedByFile, ref.line)}
                        className="flex items-baseline gap-2 rounded px-1.5 py-0.5 text-left transition-colors hover:bg-accent"
                      >
                        <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                          L{ref.line}
                        </span>
                        <span className="min-w-0 truncate font-mono text-2xs text-muted-foreground">
                          {ref.matchedText}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
