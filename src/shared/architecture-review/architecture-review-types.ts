import type { TextGenerationFailureFields } from '../text-generation/text-generation-failure-copy'

export type ArchitectureReviewFileStatus = 'added' | 'modified' | 'deleted' | 'renamed'
export type ArchitectureReviewFileArea = 'staged' | 'unstaged' | 'untracked' | 'branch'
export type ArchitectureReviewScope = 'workspace' | 'branches' | 'global'

export type ArchitectureReviewGlobalHotspotReason = 'hub' | 'large' | 'high-coupling'

export type ArchitectureReviewGlobalKeyFile = {
  path: string
  lines: number
  exportCount: number
  fanIn: number
}

export type ArchitectureReviewGlobalModule = {
  id: string
  fileCount: number
  totalLines: number
  fanIn: number
  fanOut: number
  upstreamModules: string[]
  downstreamModules: string[]
  keyFiles: ArchitectureReviewGlobalKeyFile[]
}

export type ArchitectureReviewGlobalEdge = {
  fromModule: string
  toModule: string
  count: number
}

export type ArchitectureReviewGlobalHotspot = {
  path: string
  moduleId: string
  lines: number
  fanIn: number
  fanOut: number
  reason: ArchitectureReviewGlobalHotspotReason
}

export type ArchitectureReviewGlobalScan = {
  totalFiles: number
  scannedCodeFiles: number
  totalModules: number
  totalLines: number
  truncated: boolean
  manifests: string[]
  entrypoints: string[]
  modules: ArchitectureReviewGlobalModule[]
  moduleEdges: ArchitectureReviewGlobalEdge[]
  cycles: string[][]
  hotspots: ArchitectureReviewGlobalHotspot[]
}

export type ArchitectureReviewFileChange = {
  path: string
  status: ArchitectureReviewFileStatus
  previousPath?: string
  area: ArchitectureReviewFileArea
  additions: number
  deletions: number
}

export type ArchitectureReviewUpstreamEdge = {
  fromFile: string
  target: string
  resolvedPath?: string
  kind: 'relative' | 'package' | 'alias'
}

export type ArchitectureReviewDownstreamRef = {
  targetFile: string
  referencedByFile: string
  line: number
  matchedText: string
  symbolOrPath: string
}

export type ArchitectureReviewBranchComparison = {
  baseRef: string
  targetRef: string
  baseOid: string | null
  headOid: string | null
  mergeBase: string | null
  aheadCount: number
  behindCount: number
  targetOnlyCommits: string[]
  baseOnlyCommits: string[]
  baseIncludesUncommitted?: boolean
  targetIncludesUncommitted?: boolean
}

export type ArchitectureReviewSnapshot = {
  scope?: ArchitectureReviewScope
  worktreePath: string
  branch: string | null
  baseRef: string
  targetRef?: string
  branchComparison?: ArchitectureReviewBranchComparison
  globalScan?: ArchitectureReviewGlobalScan
  fingerprint: string
  collectedAt: string
  changedFiles: ArchitectureReviewFileChange[]
  upstreamEdges: ArchitectureReviewUpstreamEdge[]
  downstreamRefs: ArchitectureReviewDownstreamRef[]
  truncatedDiff: boolean
  diffBudgetChars: number
  diffPatch: string
}

export type ArchitectureReviewFlowNodeKind =
  | 'entry'
  | 'new'
  | 'modified'
  | 'downstream'
  | 'side-effect'

export type ArchitectureReviewFlowNode = {
  id: string
  label: string
  kind: ArchitectureReviewFlowNodeKind
  file?: string
  line?: number
}

export type ArchitectureReviewFlowEdge = {
  from: string
  to: string
  label?: string
}

export type ArchitectureReviewFlow = {
  id: string
  title: string
  description: string
  nodes: ArchitectureReviewFlowNode[]
  edges: ArchitectureReviewFlowEdge[]
}

export type ArchitectureReviewRiskLevel = 'low' | 'medium' | 'high'

export type ArchitectureReviewImpactNote = {
  file: string
  direction: 'upstream' | 'downstream' | 'changed'
  risk: ArchitectureReviewRiskLevel
  reason: string
}

export type ArchitectureReviewFindingCategory =
  | 'architecture'
  | 'data-flow'
  | 'compatibility'
  | 'performance'
  | 'missing-update'
  | 'security'

export type ArchitectureReviewFinding = {
  id: string
  severity: ArchitectureReviewRiskLevel
  category: ArchitectureReviewFindingCategory
  title: string
  detail: string
  file?: string
  line?: number
  suggestion?: string
}

export type ArchitectureReviewConclusionVerdict = 'ready' | 'caution' | 'blocked'

export type ArchitectureReviewConclusion = {
  verdict: ArchitectureReviewConclusionVerdict
  headline: string
  recommendation: string
  keyDifferences: string[]
}

export type ArchitectureReviewReport = {
  summary: string
  conclusion?: ArchitectureReviewConclusion
  flows: ArchitectureReviewFlow[]
  impactNotes: ArchitectureReviewImpactNote[]
  findings: ArchitectureReviewFinding[]
}

export type ArchitectureReviewSnapshotErrorCode =
  | 'local_only'
  | 'invalid_ref'
  | 'ref_not_found'
  | 'snapshot_failed'

export type ArchitectureReviewReviewErrorCode = 'local_only' | 'parse_failed'

export type CollectArchitectureReviewSnapshotResult =
  | { success: true; snapshot: ArchitectureReviewSnapshot }
  | {
      success: false
      error: string
      errorCode?: ArchitectureReviewSnapshotErrorCode
      errorParams?: Record<string, string>
    }

export type GenerateArchitectureReviewResult =
  | { success: true; report: ArchitectureReviewReport; agentLabel?: string }
  | ({
      success: false
      canceled?: boolean
      reviewErrorCode?: ArchitectureReviewReviewErrorCode
      reviewErrorDetail?: string
    } & TextGenerationFailureFields)
