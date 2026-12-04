import { truncateDiffForPrompt } from '../source-control/ai/generation/commit-message-prompt'
import { buildGlobalScanPromptSections } from './architecture-review-global-prompt'
import { isBusinessCodeImport } from './architecture-review-map'
import type {
  ArchitectureReviewFinding,
  ArchitectureReviewFindingCategory,
  ArchitectureReviewRiskLevel,
  ArchitectureReviewSnapshot
} from './architecture-review-types'

const LANGUAGE_DESCRIPTIONS: Record<string, string> = {
  en: 'English',
  zh: 'Simplified Chinese (简体中文)',
  'zh-cn': 'Simplified Chinese (简体中文)',
  'zh-hans': 'Simplified Chinese (简体中文)',
  'zh-hant': 'Traditional Chinese (繁體中文)',
  'zh-tw': 'Traditional Chinese (繁體中文)',
  'zh-hk': 'Traditional Chinese (繁體中文)',
  ja: 'Japanese (日本語)',
  ko: 'Korean (한국어)',
  de: 'German (Deutsch)',
  es: 'Spanish (Español)',
  fr: 'French (Français)',
  pt: 'Portuguese (Português)',
  ru: 'Russian (Русский)',
  tr: 'Turkish (Türkçe)'
}

export function describeTargetLanguage(language?: string): string {
  const trimmed = language?.trim()
  if (!trimmed) {
    return 'English'
  }
  const exact = LANGUAGE_DESCRIPTIONS[trimmed.toLowerCase()]
  if (exact) {
    return exact
  }
  const base = trimmed.split('-')[0]?.toLowerCase()
  if (base && LANGUAGE_DESCRIPTIONS[base]) {
    return LANGUAGE_DESCRIPTIONS[base]
  }
  return trimmed
}

export function buildArchitectureReviewPrompt(
  snapshot: ArchitectureReviewSnapshot,
  diffBudgetChars?: number,
  language?: string
): string {
  const targetLanguage = describeTargetLanguage(language)
  const changedLines = snapshot.changedFiles.map(
    (f) => `- [${f.status}] ${f.path} (+${f.additions}/-${f.deletions})`
  )

  const upstreamLines = snapshot.upstreamEdges
    .filter((edge) => isBusinessCodeImport(edge.kind, edge.target))
    .slice(0, 25)
    .map((edge) => `- ${edge.fromFile} -> ${edge.resolvedPath ?? edge.target} (${edge.kind})`)

  const downstreamLines = snapshot.downstreamRefs
    .slice(0, 30)
    .map(
      (ref) =>
        `- ${ref.referencedByFile}:${ref.line} references ${ref.targetFile} via \`${ref.symbolOrPath}\`: ${ref.matchedText.trim().slice(0, 100)}`
    )

  const patch =
    diffBudgetChars === undefined
      ? snapshot.diffPatch
      : truncateDiffForPrompt(snapshot.diffPatch, diffBudgetChars)

  const branchCompare = snapshot.branchComparison
  const globalSections = snapshot.globalScan
    ? buildGlobalScanPromptSections(snapshot, diffBudgetChars)
    : null
  const introLines = globalSections
    ? globalSections.introLines
    : branchCompare
      ? [
          `You are performing an architectural branch comparison between base branch \`${branchCompare.baseRef}\` and target branch \`${branchCompare.targetRef}\`.`,
          'Analyze and conclude:',
          `1. Core architectural differences between \`${branchCompare.baseRef}\` and \`${branchCompare.targetRef}\`.`,
          '2. Which upstream dependencies and downstream callers/dependents are affected and WHY.',
          `3. Concrete execution and data flows changed on \`${branchCompare.targetRef}\` relative to \`${branchCompare.baseRef}\` (\`flows\`).`,
          '4. Architectural risks, breaking contract changes, merge/integration risks, missing updates, performance, or security concerns (`findings`).',
          '5. A clear overall comparison conclusion (`conclusion`) with merge readiness verdict, headline, key differences, and actionable recommendation.'
        ]
      : [
          'You are performing an architectural code review of local workspace changes.',
          'Analyze:',
          '1. What changed architecturally across modules/layers.',
          '2. Which upstream dependencies and downstream callers/dependents are affected and WHY.',
          '3. Concrete execution and data flows introduced or altered by the new/modified code (`flows`).',
          '4. Architectural risks, contract/type mismatches, missing downstream updates, performance/concurrency issues, or security/compatibility concerns (`findings`).'
        ]

  const uncommittedNotes: string[] = []
  if (branchCompare?.targetIncludesUncommitted) {
    uncommittedNotes.push(
      `Note: Target branch \`${branchCompare.targetRef}\` includes uncommitted local working-tree changes (staged/unstaged/untracked).`
    )
  }
  if (branchCompare?.baseIncludesUncommitted) {
    uncommittedNotes.push(
      `Note: Base branch \`${branchCompare.baseRef}\` includes uncommitted local working-tree changes (staged/unstaged/untracked).`
    )
  }

  const branchContextLines = globalSections
    ? globalSections.contextLines
    : branchCompare
      ? [
          `Compare mode: branch-vs-branch (\`${branchCompare.baseRef}\` -> \`${branchCompare.targetRef}\`)`,
          `Divergence: +${branchCompare.aheadCount} ahead / -${branchCompare.behindCount} behind relative to \`${branchCompare.baseRef}\``,
          `Merge base: ${branchCompare.mergeBase ?? '(none / unrelated history)'}`,
          ...uncommittedNotes,
          '',
          `Commits only in \`${branchCompare.targetRef}\`:`,
          branchCompare.targetOnlyCommits.length > 0
            ? branchCompare.targetOnlyCommits.map((c) => `- ${c}`).join('\n')
            : '(none)',
          '',
          `Commits only in \`${branchCompare.baseRef}\`:`,
          branchCompare.baseOnlyCommits.length > 0
            ? branchCompare.baseOnlyCommits.map((c) => `- ${c}`).join('\n')
            : '(none)'
        ]
      : [`Branch: ${snapshot.branch ?? '(detached)'}`, `Base ref: ${snapshot.baseRef}`]

  const detailSections = globalSections
    ? globalSections.digestSection
    : [
        'Changed files:',
        changedLines.length > 0 ? changedLines.join('\n') : '(none)',
        '',
        'Upstream dependencies of changed files:',
        upstreamLines.length > 0 ? upstreamLines.join('\n') : '(none detected)',
        '',
        'Downstream references to changed files/symbols:',
        downstreamLines.length > 0 ? downstreamLines.join('\n') : '(none detected)',
        '',
        'Diff patch:',
        '```diff',
        patch || '(empty diff)',
        '```'
      ]

  return [
    ...introLines,
    '',
    'Language requirement:',
    `- Write ALL human-readable prose fields (\`summary\`, \`conclusion.headline\`, \`conclusion.recommendation\`, \`conclusion.keyDifferences[]\`, \`flows[].title\`, \`flows[].description\`, \`flows[].nodes[].label\`, \`flows[].edges[].label\`, \`impactNotes[].reason\`, \`findings[].title\`, \`findings[].detail\`, \`findings[].suggestion\`) in ${targetLanguage}.`,
    '- Keep ALL code identifiers and Git branch/ref names verbatim without translating them: file paths, branch names, class names, function/method names, variable names, type/interface names, symbols, CLI flags, and JSON property/enum keys.',
    '',
    'Output requirement:',
    'Return ONLY valid JSON matching this exact shape (no markdown fences, no prose outside JSON):',
    '{',
    '  "summary": "1-3 concise sentences explaining the architectural change and overall risk.",',
    '  "conclusion": {',
    '    "verdict": "ready",',
    '    "headline": "One-sentence bottom-line conclusion on this comparison.",',
    '    "recommendation": "Concrete merge / follow-up recommendation.",',
    '    "keyDifferences": ["Key architectural difference 1", "Key architectural difference 2"]',
    '  },',
    '  "flows": [',
    '    {',
    '      "id": "flow-1",',
    '      "title": "Short flow name",',
    '      "description": "How data/control flows through the new or changed code.",',
    '      "nodes": [',
    '        { "id": "step1", "label": "Trigger / Entry", "kind": "entry", "file": "relative/path.ts", "line": 12 }',
    '      ],',
    '      "edges": [',
    '        { "from": "step1", "to": "step2", "label": "optional action" }',
    '      ]',
    '    }',
    '  ],',
    '  "impactNotes": [',
    '    { "file": "relative/path.ts", "direction": "downstream", "risk": "medium", "reason": "Why this file is affected." }',
    '  ],',
    '  "findings": [',
    '    { "id": "f1", "severity": "high", "category": "architecture", "title": "Short title", "detail": "Concrete explanation", "file": "relative/path.ts", "line": 42, "suggestion": "Actionable fix" }',
    '  ]',
    '}',
    '',
    'Rules:',
    '- Do NOT call tools, run commands, or read files from disk; base your JSON response solely on the snapshot provided below.',
    '- `conclusion.verdict` must be one of: "ready" (safe / clean), "caution" (mergeable after addressing notes), "blocked" (high risk / breaking contract / conflicts needing resolution).',
    '- `kind` in flow nodes must be one of: "entry", "new", "modified", "downstream", "side-effect".',
    '- `direction` in impactNotes must be one of: "upstream", "downstream", "changed".',
    '- `risk` and `severity` must be one of: "high", "medium", "low".',
    '- `category` in findings must be one of: "architecture", "data-flow", "compatibility", "performance", "missing-update", "security".',
    '- Always cite real relative file paths and positive integer line numbers grounded in the context/diff below; omit `file`/`line` if unsure rather than inventing them.',
    '- Keep flows focused on the actual newly added or changed execution paths (3 to 8 nodes per flow).',
    '- Keep the JSON concise: at most 2-3 flows (3-6 nodes each), at most 6 high-signal findings, and at most 8 impactNotes.',
    '- Do NOT report findings about Git working-tree or tracking status (such as untracked files, unstaged/uncommitted changes, or reminders to run git add / git commit); focus strictly on code architecture, contracts, data flow, bugs, performance, and security.',
    '',
    ...branchContextLines,
    '',
    ...detailSections
  ].join('\n')
}

export type FindingsPromptOptions = {
  summary?: string
  intro?: string
  contextLabel?: string
  generalLocation?: string
  suggestionLabel?: string
  severityLabels?: Partial<Record<ArchitectureReviewRiskLevel, string>>
  categoryLabels?: Partial<Record<ArchitectureReviewFindingCategory, string>>
}

export function formatArchitectureFindingsPrompt(
  findings: readonly ArchitectureReviewFinding[],
  optionsOrSummary?: string | FindingsPromptOptions
): string {
  const options: FindingsPromptOptions =
    typeof optionsOrSummary === 'string' ? { summary: optionsOrSummary } : (optionsOrSummary ?? {})
  const blocks: string[] = [
    options.intro ??
      'Please investigate the following architecture review findings first. Do NOT modify any code directly—verify whether each issue is real, analyze the root cause and impact, and report your findings and proposed plan before making any changes:'
  ]
  if (options.summary?.trim()) {
    blocks.push('', `${options.contextLabel ?? 'Context'}: ${options.summary.trim()}`)
  }
  findings.forEach((finding, index) => {
    const location = finding.file
      ? `${finding.file}${finding.line ? `:${finding.line}` : ''}`
      : (options.generalLocation ?? 'general')
    const severityLabel =
      options.severityLabels?.[finding.severity] ?? finding.severity.toUpperCase()
    const categoryLabel = options.categoryLabels?.[finding.category] ?? finding.category
    blocks.push(
      '',
      `${index + 1}. [${severityLabel}][${categoryLabel}] ${finding.title} (${location})`,
      `   ${finding.detail}`
    )
    if (finding.suggestion?.trim()) {
      blocks.push(`   ${options.suggestionLabel ?? 'Suggestion'}: ${finding.suggestion.trim()}`)
    }
  })
  return blocks.join('\n')
}
