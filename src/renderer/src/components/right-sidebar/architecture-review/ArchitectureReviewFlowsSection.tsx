import React, { useMemo, useState } from 'react'
import { Loader2, Sparkles, Workflow } from 'lucide-react'
import {
  buildFlowMermaidDiagram,
  buildFlowSequenceDiagram
} from '../../../../../shared/architecture-review/architecture-review-flow-mermaid'
import type { ArchitectureReviewFlow } from '../../../../../shared/architecture-review/architecture-review-types'
import MermaidBlock from '@/components/editor/diagrams/MermaidBlock'
import { useMermaidDiagramExpand } from '@/components/editor/diagrams/use-mermaid-diagram-expand'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDocumentDarkTheme } from '@/hooks/theme/use-document-dark-theme'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { flowNodeKindLabel } from './architecture-review-labels'

type FlowDiagramMode = 'flowchart' | 'sequence'

type ArchitectureReviewFlowsSectionProps = {
  flows: readonly ArchitectureReviewFlow[]
  hasReport: boolean
  generatingReport: boolean
  onGenerateAi: () => void
  onOpenFile: (relativePath: string, line?: number) => void
}

function FlowCard({
  t,
  flow,
  diagramMode,
  isDark,
  onExpand,
  onOpenFile
}: {
  t: Translate
  flow: ArchitectureReviewFlow
  diagramMode: FlowDiagramMode
  isDark: boolean
  onExpand: ReturnType<typeof useMermaidDiagramExpand>
  onOpenFile: (relativePath: string, line?: number) => void
}): React.JSX.Element {
  const diagram = useMemo(() => {
    if (diagramMode === 'sequence') {
      return buildFlowSequenceDiagram(flow) ?? buildFlowMermaidDiagram(flow)
    }
    return buildFlowMermaidDiagram(flow)
  }, [diagramMode, flow])

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="border-b border-border px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Workflow className="size-3.5 shrink-0 text-muted-foreground" />
          <h4 className="text-xs font-medium text-foreground">{flow.title}</h4>
        </div>
        {flow.description && (
          <p className="mt-1 text-xs text-muted-foreground">{flow.description}</p>
        )}
      </div>

      {diagram && (
        <div className="border-b border-border p-2 overflow-x-auto">
          <MermaidBlock content={diagram} isDark={isDark} onExpand={onExpand} />
        </div>
      )}

      {flow.nodes.length > 0 && (
        <div className="divide-y divide-border/60">
          {flow.nodes.map((node, index) => (
            <div key={node.id} className="flex items-start justify-between gap-2 px-3 py-1.5">
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                  {index + 1}.
                </span>
                <span className="text-xs text-foreground">{node.label}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Badge variant="outline">{flowNodeKindLabel(t, node.kind)}</Badge>
                {node.file && (
                  <button
                    type="button"
                    onClick={() => onOpenFile(node.file!, node.line)}
                    className="max-w-36 truncate font-mono text-2xs text-muted-foreground hover:text-foreground hover:underline"
                    title={node.line ? `${node.file}:${node.line}` : node.file}
                  >
                    {node.file.split('/').pop()}
                    {node.line ? `:${node.line}` : ''}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ArchitectureReviewFlowsSection({
  flows,
  hasReport,
  generatingReport,
  onGenerateAi,
  onOpenFile
}: ArchitectureReviewFlowsSectionProps): React.JSX.Element {
  const t = useTranslate()
  const isDark = useDocumentDarkTheme()
  const expandDiagram = useMermaidDiagramExpand()
  const [diagramMode, setDiagramMode] = useState<FlowDiagramMode>('flowchart')

  if (generatingReport && flows.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-4 text-xs text-muted-foreground">
        <Loader2 className="size-4 shrink-0 animate-spin" />
        <span>
          {t(
            'architectureReview.flows.loading',
            'Analyzing execution flows and downstream integration...'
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
            'architectureReview.aiCard.flowsEmptyHint',
            'Run AI analysis to generate execution flow diagrams for this scan.'
          )}
        </p>
        <Button type="button" variant="secondary" size="toolbar" onClick={onGenerateAi}>
          <Sparkles className="size-3" />
          <span>{t('architectureReview.aiCard.cta', 'Run AI Analysis')}</span>
        </Button>
      </div>
    )
  }

  if (flows.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card px-3 py-4 text-xs text-muted-foreground">
        {t(
          'architectureReview.flows.empty',
          'No new or modified execution flows were identified yet.'
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-end">
        <div className="flex rounded-md border border-border bg-background p-0.5">
          <button
            type="button"
            onClick={() => setDiagramMode('flowchart')}
            className={cn(
              'rounded px-2 py-0.5 text-2xs font-medium transition-colors',
              diagramMode === 'flowchart'
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('architectureReview.flows.modeFlowchart', 'Flowchart')}
          </button>
          <button
            type="button"
            onClick={() => setDiagramMode('sequence')}
            className={cn(
              'rounded px-2 py-0.5 text-2xs font-medium transition-colors',
              diagramMode === 'sequence'
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('architectureReview.flows.modeSequence', 'Sequence')}
          </button>
        </div>
      </div>

      {flows.map((flow) => (
        <FlowCard
          key={flow.id}
          t={t}
          flow={flow}
          diagramMode={diagramMode}
          isDark={isDark}
          onExpand={expandDiagram}
          onOpenFile={onOpenFile}
        />
      ))}
    </div>
  )
}
