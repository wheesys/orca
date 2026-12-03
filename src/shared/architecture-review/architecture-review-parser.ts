import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import type {
  ArchitectureReviewConclusion,
  ArchitectureReviewFinding,
  ArchitectureReviewFlow,
  ArchitectureReviewImpactNote,
  ArchitectureReviewReport
} from './architecture-review-types'

const flowNodeSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().min(1).max(120),
    label: z.string().min(1).max(200),
    kind: z.enum(['entry', 'new', 'modified', 'downstream', 'side-effect']).default('new'),
    file: z.string().max(1024).optional(),
    line: z.number().int().positive().optional()
  })
)

const flowEdgeSchema = lazyZodSchema(() =>
  z.object({
    from: z.string().min(1).max(120),
    to: z.string().min(1).max(120),
    label: z.string().max(120).optional()
  })
)

const flowSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().max(120).optional(),
    title: z.string().min(1).max(200),
    description: z.string().max(2000).default(''),
    nodes: z.array(flowNodeSchema).max(40).default([]),
    edges: z.array(flowEdgeSchema).max(80).default([])
  })
)

const impactNoteSchema = lazyZodSchema(() =>
  z.object({
    file: z.string().min(1).max(1024),
    direction: z.enum(['upstream', 'downstream', 'changed']).default('downstream'),
    risk: z.enum(['low', 'medium', 'high']).default('medium'),
    reason: z.string().min(1).max(1000)
  })
)

const findingSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().max(120).optional(),
    severity: z.enum(['high', 'medium', 'low']).default('medium'),
    category: z
      .enum([
        'architecture',
        'data-flow',
        'compatibility',
        'performance',
        'missing-update',
        'security'
      ])
      .default('architecture'),
    title: z.string().min(1).max(300),
    detail: z.string().min(1).max(4000),
    file: z.string().max(1024).optional(),
    line: z.number().int().positive().optional(),
    suggestion: z.string().max(2000).optional()
  })
)

const conclusionSchema = lazyZodSchema(() =>
  z.object({
    verdict: z.enum(['ready', 'caution', 'blocked']).default('caution'),
    headline: z.string().min(1).max(400),
    recommendation: z.string().min(1).max(2000),
    keyDifferences: z.array(z.string().min(1).max(400)).max(8).default([])
  })
)

export const architectureReviewReportSchema = lazyZodSchema(() =>
  z.object({
    summary: z.string().min(1).max(4000),
    conclusion: conclusionSchema.optional(),
    flows: z.array(flowSchema).max(12).default([]),
    impactNotes: z.array(impactNoteSchema).max(60).default([]),
    findings: z.array(findingSchema).max(50).default([])
  })
)

function stripThinkBlocks(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim()
  const fenced = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed)
  if (fenced?.[1]) {
    return fenced[1].trim()
  }
  return trimmed
}

function extractOutermostJsonObject(text: string): string {
  const start = text.indexOf('{')
  if (start === -1) {
    return text
  }
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        return text.slice(start, i + 1)
      }
    }
  }
  const end = text.lastIndexOf('}')
  return end > start ? text.slice(start, end + 1) : text
}

function normalizeRelativeFilePath(
  file: string | undefined,
  knownFiles?: ReadonlySet<string>
): string | undefined {
  if (!file) {
    return undefined
  }
  const normalized = file.replace(/\\/g, '/').replace(/^\.\//, '').trim()
  if (!normalized) {
    return undefined
  }
  if (knownFiles && knownFiles.size > 0) {
    if (knownFiles.has(normalized)) {
      return normalized
    }
    const stripped = normalized.replace(/^\/+/, '')
    if (knownFiles.has(stripped)) {
      return stripped
    }
    return normalized.startsWith('/') ? undefined : normalized
  }
  return normalized.startsWith('/') ? undefined : normalized
}

const GIT_UNTRACKED_FINDING_RE =
  /(?:(?:git|file|files|change|changes|worktree|working\s+tree)\b[^.\n]{0,40}\buntracked\b|\buntracked\b[^.\n]{0,40}\b(?:git|file|files|commit|stage|staged|repo|repository)\b|\bgit\s+add\b|not\s+tracked\s+by\s+git|未追踪文件|未跟踪文件|git\s*未追踪|git\s*未跟踪|未被\s*git\s*(?:追踪|跟踪)|未加入\s*git|文件(?:处于|为)?未(?:追踪|跟踪))/i

function isGitTrackingNoiseFinding(title: string, detail: string): boolean {
  return GIT_UNTRACKED_FINDING_RE.test(title) || GIT_UNTRACKED_FINDING_RE.test(detail)
}

export function parseArchitectureReviewOutput(
  rawOutput: string,
  knownFiles?: ReadonlySet<string>
): ArchitectureReviewReport {
  const candidates = [
    extractOutermostJsonObject(stripCodeFence(rawOutput)),
    extractOutermostJsonObject(stripCodeFence(stripThinkBlocks(rawOutput)))
  ]

  let parsedJson: unknown
  let lastError: unknown
  for (const candidate of candidates) {
    try {
      parsedJson = JSON.parse(candidate)
      break
    } catch (error) {
      lastError = error
    }
  }
  if (parsedJson === undefined) {
    throw lastError instanceof Error ? lastError : new Error('Failed to parse JSON output.')
  }

  const validated = architectureReviewReportSchema.parse(parsedJson)

  const flows: ArchitectureReviewFlow[] = validated.flows.map((flow, flowIndex) => ({
    id: flow.id?.trim() || `flow-${flowIndex + 1}`,
    title: flow.title.trim(),
    description: flow.description.trim(),
    nodes: flow.nodes.map((node) => ({
      id: node.id.trim(),
      label: node.label.trim(),
      kind: node.kind,
      file: normalizeRelativeFilePath(node.file, knownFiles),
      line: node.line
    })),
    edges: flow.edges.map((edge) => ({
      from: edge.from.trim(),
      to: edge.to.trim(),
      ...(edge.label?.trim() ? { label: edge.label.trim() } : {})
    }))
  }))

  const impactNotes: ArchitectureReviewImpactNote[] = validated.impactNotes
    .map((note) => {
      const file = normalizeRelativeFilePath(note.file, knownFiles)
      if (!file) {
        return null
      }
      return {
        file,
        direction: note.direction,
        risk: note.risk,
        reason: note.reason.trim()
      }
    })
    .filter((note): note is ArchitectureReviewImpactNote => note !== null)

  const findings: ArchitectureReviewFinding[] = validated.findings
    .filter((finding) => !isGitTrackingNoiseFinding(finding.title, finding.detail))
    .map((finding, index) => ({
      id: finding.id?.trim() || `finding-${index + 1}`,
      severity: finding.severity,
      category: finding.category,
      title: finding.title.trim(),
      detail: finding.detail.trim(),
      file: normalizeRelativeFilePath(finding.file, knownFiles),
      line: finding.line,
      ...(finding.suggestion?.trim() ? { suggestion: finding.suggestion.trim() } : {})
    }))

  const conclusion: ArchitectureReviewConclusion | undefined = validated.conclusion
    ? {
        verdict: validated.conclusion.verdict,
        headline: validated.conclusion.headline.trim(),
        recommendation: validated.conclusion.recommendation.trim(),
        keyDifferences: Array.from(
          new Set(validated.conclusion.keyDifferences.map((item) => item.trim()).filter(Boolean))
        )
      }
    : undefined

  return {
    summary: validated.summary.trim(),
    ...(conclusion ? { conclusion } : {}),
    flows,
    impactNotes,
    findings
  }
}
