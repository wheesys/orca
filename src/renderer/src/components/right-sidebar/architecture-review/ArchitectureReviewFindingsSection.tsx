import React, { useMemo, useState } from 'react'
import { Check, Copy, Loader2, Send, ShieldAlert, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { formatArchitectureFindingsPrompt } from '../../../../../shared/architecture-review/architecture-review-prompt'
import type {
  ArchitectureReviewFinding,
  ArchitectureReviewRiskLevel,
  ArchitectureReviewScope
} from '../../../../../shared/architecture-review/architecture-review-types'
import { ReviewNotesSendMenuContent } from '@/components/editor/review-note-delivery/ReviewNotesSendMenuContent'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import {
  buildFindingsPromptOptions,
  findingCategoryLabel,
  riskLabel
} from './architecture-review-labels'

type ArchitectureReviewFindingsSectionProps = {
  worktreeId: string
  activeGroupId: string
  scope?: ArchitectureReviewScope
  summary?: string
  findings: readonly ArchitectureReviewFinding[]
  hasReport: boolean
  generatingReport: boolean
  onGenerateAi: () => void
  onOpenFile: (relativePath: string, line?: number) => void
}

const SEVERITY_VARIANT: Record<
  ArchitectureReviewRiskLevel,
  'destructive' | 'secondary' | 'outline'
> = {
  high: 'destructive',
  medium: 'secondary',
  low: 'outline'
}

export function ArchitectureReviewFindingsSection({
  worktreeId,
  activeGroupId,
  scope,
  summary,
  findings,
  hasReport,
  generatingReport,
  onGenerateAi,
  onOpenFile
}: ArchitectureReviewFindingsSectionProps): React.JSX.Element {
  const t = useTranslate()
  const [deselectedIds, setDeselectedIds] = useState<Set<string>>(() => new Set())
  const [prevFindings, setPrevFindings] = useState(findings)
  const [copied, setCopied] = useState(false)
  const [sendMenuOpen, setSendMenuOpen] = useState(false)
  const [singleSendFindingId, setSingleSendFindingId] = useState<string | null>(null)

  if (prevFindings !== findings) {
    setPrevFindings(findings)
    setDeselectedIds(new Set())
    setSingleSendFindingId(null)
  }

  const selectedFindings = useMemo(
    () => findings.filter((finding) => !deselectedIds.has(finding.id)),
    [deselectedIds, findings]
  )

  const promptOptions = useMemo(
    () => buildFindingsPromptOptions(t, summary, scope),
    [scope, summary, t]
  )

  const promptText = useMemo(
    () =>
      selectedFindings.length > 0
        ? formatArchitectureFindingsPrompt(selectedFindings, promptOptions)
        : '',
    [promptOptions, selectedFindings]
  )

  const toggleFinding = (id: string): void => {
    setDeselectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleCopy = async (): Promise<void> => {
    if (!promptText) {
      return
    }
    try {
      await window.api.ui.writeClipboardText(promptText)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error(t('architectureReview.findings.copyFailed', 'Failed to copy findings'))
    }
  }

  if (generatingReport && findings.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-4 text-xs text-muted-foreground">
        <Loader2 className="size-4 shrink-0 animate-spin" />
        <span>
          {t(
            'architectureReview.findings.loading',
            'Reviewing architectural risks and contracts...'
          )}
        </span>
      </div>
    )
  }

  if (!hasReport) {
    return (
      <div className="flex flex-col items-start gap-2.5 rounded-lg border border-border bg-card p-3">
        <p className="text-xs text-muted-foreground">
          {t(
            'architectureReview.aiCard.findingsEmptyHint',
            'Run AI analysis to generate architectural risk findings for this scan.'
          )}
        </p>
        <Button type="button" variant="secondary" size="toolbar" onClick={onGenerateAi}>
          <Sparkles className="size-3" />
          <span>{t('architectureReview.aiCard.cta', 'Run AI Analysis')}</span>
        </Button>
      </div>
    )
  }

  if (findings.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-4 text-xs text-muted-foreground">
        <ShieldAlert className="size-4 shrink-0" />
        <span>
          {t(
            'architectureReview.findings.empty',
            'No architectural findings reported for these changes.'
          )}
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          {t('architectureReview.findings.selectedCount', '{{selected}} of {{total}} selected', {
            selected: selectedFindings.length,
            total: findings.length
          })}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="toolbar"
            disabled={selectedFindings.length === 0}
            onClick={() => void handleCopy()}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            <span>{t('architectureReview.findings.copy', 'Copy')}</span>
          </Button>

          <DropdownMenu open={sendMenuOpen} onOpenChange={setSendMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="default"
                size="toolbar"
                disabled={selectedFindings.length === 0}
              >
                <Send className="size-3.5" />
                <span>{t('architectureReview.findings.sendToAgent', 'Send to agent')}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-60">
              {sendMenuOpen && (
                <ReviewNotesSendMenuContent
                  worktreeId={worktreeId}
                  groupId={activeGroupId}
                  prompt={promptText}
                  onPromptDelivered={() => setSendMenuOpen(false)}
                />
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {findings.map((finding) => {
          const checked = !deselectedIds.has(finding.id)
          return (
            <div key={finding.id} className="rounded-lg border border-border bg-card p-3">
              <div className="flex items-start gap-2">
                <Checkbox
                  size="sm"
                  checked={checked}
                  onCheckedChange={() => toggleFinding(finding.id)}
                  className="mt-0.5"
                  aria-label={finding.title}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={SEVERITY_VARIANT[finding.severity]}>
                        {riskLabel(t, finding.severity)}
                      </Badge>
                      <Badge variant="outline">{findingCategoryLabel(t, finding.category)}</Badge>
                      <span className="text-xs font-medium text-foreground">{finding.title}</span>
                    </div>
                    <DropdownMenu
                      open={singleSendFindingId === finding.id}
                      onOpenChange={(open) => setSingleSendFindingId(open ? finding.id : null)}
                    >
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost-muted"
                          size="icon-xs"
                          aria-label={t(
                            'architectureReview.findings.sendSingleToAgent',
                            'Send this finding to agent'
                          )}
                          title={t(
                            'architectureReview.findings.sendSingleToAgent',
                            'Send this finding to agent'
                          )}
                        >
                          <Send className="size-3" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-60">
                        {singleSendFindingId === finding.id && (
                          <ReviewNotesSendMenuContent
                            worktreeId={worktreeId}
                            groupId={activeGroupId}
                            prompt={formatArchitectureFindingsPrompt([finding], promptOptions)}
                            onPromptDelivered={() => setSingleSendFindingId(null)}
                          />
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">{finding.detail}</p>
                  {finding.suggestion && (
                    <p className="mt-1.5 rounded bg-accent/60 px-2 py-1 text-xs text-foreground">
                      {finding.suggestion}
                    </p>
                  )}
                  {finding.file && (
                    <button
                      type="button"
                      onClick={() => onOpenFile(finding.file!, finding.line)}
                      className="mt-1.5 font-mono text-2xs text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {finding.file}
                      {finding.line ? `:${finding.line}` : ''}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
