import React, { useState } from 'react'
import { Loader2, Network, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ArchitectureReviewBranchCompareBar } from './ArchitectureReviewBranchCompareBar'
import { ArchitectureReviewConclusionCard } from './ArchitectureReviewConclusionCard'
import { ArchitectureReviewFindingsSection } from './ArchitectureReviewFindingsSection'
import { ArchitectureReviewFlowsSection } from './ArchitectureReviewFlowsSection'
import { ArchitectureReviewImpactSection } from './ArchitectureReviewImpactSection'
import { ArchitectureReviewPanelHeader } from './ArchitectureReviewPanelHeader'
import { useArchitectureReviewState } from './use-architecture-review-state'

type ReviewSubTab = 'impact' | 'flows' | 'findings'

export default function ArchitectureReviewPanel(): React.JSX.Element {
  const t = useTranslate()
  const {
    worktreeId,
    activeGroupId,
    repoId,
    repoHostId,
    isFolder,
    isRemote,
    isLocalGitWorkspace,
    mode,
    setMode,
    compareSelection,
    setCompareBranches,
    swapCompareBranches,
    entry,
    setBaseRef,
    refresh,
    cancel,
    openFileAtLine,
    openFileDiff
  } = useArchitectureReviewState()
  const [subTab, setSubTab] = useState<ReviewSubTab>('impact')

  const isLoading = entry.collectingSnapshot || entry.generatingReport
  const snapshot = entry.snapshot
  const report = entry.report
  const activeBaseLabel =
    entry.baseRef ?? snapshot?.baseRef ?? t('architectureReview.baseRef.auto', 'auto')

  if (!worktreeId) {
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-xs text-muted-foreground">
        {t('architectureReview.noWorkspace', 'Select a workspace to inspect changes.')}
      </div>
    )
  }

  if (!isLocalGitWorkspace) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <Network className="size-6 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">
          {isRemote
            ? t(
                'architectureReview.remoteUnsupported',
                'Architecture Review currently supports local Git workspaces only.'
              )
            : isFolder
              ? t(
                  'architectureReview.folderUnsupported',
                  'Architecture Review requires a Git-backed workspace.'
                )
              : t(
                  'architectureReview.workspaceUnsupported',
                  'Architecture Review is unavailable for this workspace.'
                )}
        </p>
      </div>
    )
  }

  const canCompareBranches = Boolean(
    compareSelection.baseRef &&
    compareSelection.targetRef &&
    compareSelection.baseRef !== compareSelection.targetRef
  )
  const canRefresh = mode === 'workspace' || canCompareBranches

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <ArchitectureReviewPanelHeader
        repoId={repoId}
        mode={mode}
        activeBaseLabel={activeBaseLabel}
        currentBaseRef={entry.baseRef ?? snapshot?.baseRef}
        isLoading={isLoading}
        canRefresh={canRefresh}
        onChangeMode={setMode}
        onSelectBaseRef={(ref) => {
          setBaseRef(ref)
          void refresh({ baseRef: ref, mode: 'workspace' })
        }}
        onRefresh={() => void refresh()}
        onCancel={() => void cancel()}
      />

      {mode === 'branches' && repoId && (
        <ArchitectureReviewBranchCompareBar
          repoId={repoId}
          hostId={repoHostId}
          baseRef={compareSelection.baseRef}
          targetRef={compareSelection.targetRef}
          branchComparison={snapshot?.branchComparison}
          isLoading={isLoading}
          onChangeBranches={setCompareBranches}
          onSwapBranches={swapCompareBranches}
          onCompare={() => void refresh({ mode: 'branches' })}
        />
      )}

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek p-3">
        <div className="flex flex-col gap-3">
          {entry.snapshotError && (
            <div className="rounded-lg border border-destructive/40 bg-card p-3 text-xs text-destructive">
              {entry.snapshotError}
            </div>
          )}

          {entry.reviewError && (
            <div className="rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                {t('architectureReview.aiErrorTitle', 'AI architecture summary failed')}
              </p>
              <p className="mt-1">{entry.reviewError}</p>
            </div>
          )}

          {!snapshot && !entry.collectingSnapshot && !entry.snapshotError && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card px-4 py-8 text-center">
              <Network className="size-6 text-muted-foreground" />
              <div className="flex flex-col gap-1">
                <p className="text-xs font-medium text-foreground">
                  {mode === 'branches'
                    ? t(
                        'architectureReview.branchCompare.emptyTitle',
                        'Compare two branches to review architectural differences'
                      )
                    : t(
                        'architectureReview.empty.title',
                        'Inspect changes after files are written to disk'
                      )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {mode === 'branches'
                    ? t(
                        'architectureReview.branchCompare.emptyDescription',
                        'Select a base and target branch above to map impacted modules, flow changes, and merge readiness.'
                      )
                    : t(
                        'architectureReview.empty.description',
                        'Maps upstream/downstream references, diagrams new execution flows, and highlights architectural risks.'
                      )}
                </p>
              </div>
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={!canRefresh}
                onClick={() => void refresh()}
              >
                <RefreshCw className="size-3.5" />
                <span>
                  {mode === 'branches'
                    ? t('architectureReview.branchCompare.emptyCta', 'Compare Branches')
                    : t('architectureReview.empty.cta', 'Run Architecture Review')}
                </span>
              </Button>
            </div>
          )}

          {entry.collectingSnapshot && !snapshot && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-4 text-xs text-muted-foreground">
              <Loader2 className="size-4 shrink-0 animate-spin" />
              <span>
                {t('architectureReview.collecting', 'Scanning git diff and references...')}
              </span>
            </div>
          )}

          {snapshot && snapshot.changedFiles.length === 0 && (
            <div className="rounded-lg border border-border bg-card px-3 py-4 text-xs text-muted-foreground">
              {snapshot.branchComparison
                ? t(
                    'architectureReview.branchCompare.noDifferences',
                    'No file differences found between {{baseRef}} and {{targetRef}}.',
                    {
                      baseRef: snapshot.branchComparison.baseRef,
                      targetRef: snapshot.branchComparison.targetRef
                    }
                  )
                : t('architectureReview.noChanges', 'No changes found against {{baseRef}}.', {
                    baseRef: snapshot.baseRef
                  })}
            </div>
          )}

          {snapshot && snapshot.changedFiles.length > 0 && (
            <>
              {report ? (
                <ArchitectureReviewConclusionCard report={report} agentLabel={entry.agentLabel} />
              ) : (
                entry.generatingReport && (
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-xs text-muted-foreground">
                    <Loader2 className="size-3.5 shrink-0 animate-spin" />
                    <span>
                      {t(
                        'architectureReview.generating',
                        'Generating flow diagrams and architectural review...'
                      )}
                    </span>
                  </div>
                )
              )}

              <div className="grid grid-cols-3 gap-1 rounded-md border border-border bg-background p-0.5">
                <button
                  type="button"
                  onClick={() => setSubTab('impact')}
                  className={cn(
                    'rounded px-2 py-1 text-xs font-medium transition-colors',
                    subTab === 'impact'
                      ? 'bg-accent text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t('architectureReview.tabs.impact', 'Impact')}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('flows')}
                  className={cn(
                    'rounded px-2 py-1 text-xs font-medium transition-colors',
                    subTab === 'flows'
                      ? 'bg-accent text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t('architectureReview.tabs.flows', 'Flows')}
                  {report && report.flows.length > 0 ? ` (${report.flows.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('findings')}
                  className={cn(
                    'rounded px-2 py-1 text-xs font-medium transition-colors',
                    subTab === 'findings'
                      ? 'bg-accent text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t('architectureReview.tabs.findings', 'Review')}
                  {report && report.findings.length > 0 ? ` (${report.findings.length})` : ''}
                </button>
              </div>

              {subTab === 'impact' && (
                <ArchitectureReviewImpactSection
                  snapshot={snapshot}
                  impactNotes={report?.impactNotes ?? []}
                  onOpenDiff={openFileDiff}
                  onOpenFile={openFileAtLine}
                />
              )}

              {subTab === 'flows' && (
                <ArchitectureReviewFlowsSection
                  flows={report?.flows ?? []}
                  generatingReport={entry.generatingReport}
                  onOpenFile={openFileAtLine}
                />
              )}

              {subTab === 'findings' && (
                <ArchitectureReviewFindingsSection
                  worktreeId={worktreeId}
                  activeGroupId={activeGroupId}
                  summary={report?.summary}
                  findings={report?.findings ?? []}
                  generatingReport={entry.generatingReport}
                  onOpenFile={openFileAtLine}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
