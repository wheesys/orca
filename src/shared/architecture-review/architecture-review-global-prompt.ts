import { truncateDiffForPrompt } from '../source-control/ai/generation/commit-message-prompt'
import type {
  ArchitectureReviewGlobalScan,
  ArchitectureReviewSnapshot
} from './architecture-review-types'

const MAX_DIGEST_CHARS = 22_000

export function formatGlobalScanDigest(
  scan: ArchitectureReviewGlobalScan,
  manifestSnippets: readonly { path: string; excerpt: string }[]
): string {
  const sections: string[] = [
    `Stats: totalFiles=${scan.totalFiles}, scannedCodeFiles=${scan.scannedCodeFiles}, totalModules=${scan.totalModules}, totalLines=${scan.totalLines}, truncated=${String(scan.truncated)}`
  ]
  if (scan.entrypoints.length > 0) {
    sections.push('', 'Entrypoints:', ...scan.entrypoints.map((p) => `- ${p}`))
  }
  if (scan.modules.length > 0) {
    sections.push(
      '',
      'Modules (top by architectural weight):',
      ...scan.modules.map((m) => {
        const keyList = m.keyFiles.map((k) => `${k.path}(in=${k.fanIn},${k.lines}L)`).join(', ')
        return `- ${m.id}: files=${m.fileCount}, lines=${m.totalLines}, fanIn=${m.fanIn}, fanOut=${m.fanOut}, key=[${keyList}]`
      })
    )
  }
  if (scan.moduleEdges.length > 0) {
    sections.push(
      '',
      'Top Cross-Module Dependencies:',
      ...scan.moduleEdges.slice(0, 40).map((e) => `- ${e.fromModule} -> ${e.toModule} (${e.count})`)
    )
  }
  if (scan.cycles.length > 0) {
    sections.push(
      '',
      'Circular Module Dependencies:',
      ...scan.cycles.map((cycle) => `- ${cycle.join(' -> ')}`)
    )
  }
  if (scan.hotspots.length > 0) {
    sections.push(
      '',
      'Hotspots:',
      ...scan.hotspots.map(
        (h) => `- [${h.reason}] ${h.path} (${h.lines}L, fanIn=${h.fanIn}, fanOut=${h.fanOut})`
      )
    )
  }
  if (manifestSnippets.length > 0) {
    sections.push('', 'Manifest excerpts:')
    for (const item of manifestSnippets) {
      sections.push(`--- ${item.path} ---`, item.excerpt)
    }
  }
  const text = sections.join('\n')
  return text.length > MAX_DIGEST_CHARS
    ? `${text.slice(0, MAX_DIGEST_CHARS)}\n... (global digest truncated)`
    : text
}

export function buildGlobalScanPromptSections(
  snapshot: ArchitectureReviewSnapshot,
  diffBudgetChars?: number
): {
  introLines: string[]
  contextLines: string[]
  digestSection: string[]
} {
  const scan = snapshot.globalScan!
  const patch =
    diffBudgetChars === undefined
      ? snapshot.diffPatch
      : truncateDiffForPrompt(snapshot.diffPatch, diffBudgetChars)

  const introLines = [
    'You are performing a whole-repository architectural audit (global scan) of the workspace.',
    'Analyze:',
    '1. Overall architecture, module boundaries, layering, and key entrypoints (`summary` & `conclusion`).',
    '2. Core end-to-end execution and data flows spanning modules (`flows`).',
    '3. High-impact hubs, coupling bottlenecks, circular module dependencies, or oversized files (`impactNotes` & `findings`).',
    '4. A concrete overall architectural health verdict (`conclusion`: ready / caution / blocked) and actionable refactoring priorities.'
  ]

  const contextLines = [
    `Scan mode: global-scan`,
    `Branch: ${snapshot.branch ?? '(none / folder workspace)'}`,
    `Repository stats: ${scan.totalFiles} total files, ${scan.scannedCodeFiles} scanned code files${scan.truncated ? ' (evenly sampled)' : ''}, ${scan.totalModules} modules, ${scan.totalLines} lines`,
    `Manifests: ${scan.manifests.length > 0 ? scan.manifests.join(', ') : '(none)'}`,
    `Entrypoints: ${scan.entrypoints.length > 0 ? scan.entrypoints.join(', ') : '(none)'}`,
    `Detected module cycles: ${scan.cycles.length > 0 ? scan.cycles.map((c) => c.join(' -> ')).join(' | ') : '(none)'}`
  ]

  const digestSection = [
    'Top modules:',
    scan.modules.length > 0
      ? scan.modules
          .slice(0, 20)
          .map(
            (m) =>
              `- ${m.id}: ${m.fileCount} files, ${m.totalLines} lines, fanIn=${m.fanIn}, fanOut=${m.fanOut}`
          )
          .join('\n')
      : '(none)',
    '',
    'Top hotspots:',
    scan.hotspots.length > 0
      ? scan.hotspots
          .map(
            (h) => `- [${h.reason}] ${h.path} (${h.lines}L, fanIn=${h.fanIn}, fanOut=${h.fanOut})`
          )
          .join('\n')
      : '(none)',
    '',
    'Global structural digest & manifests:',
    '```text',
    patch || '(empty scan digest)',
    '```'
  ]

  return { introLines, contextLines, digestSection }
}
