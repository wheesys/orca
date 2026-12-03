import path from 'node:path'

const LOCKFILE_BASENAMES = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  'Cargo.lock',
  'poetry.lock',
  'composer.lock',
  'Gemfile.lock'
])

const CODE_EXTENSION_RE =
  /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go|rs|java|kt|scala|c|cc|cpp|h|hpp|cs|rb|php|swift|vue|svelte)$/i
const NOISY_IMPACT_DIR_RE =
  /(?:^|\/)(?:docs|config|tests|test|__tests__|__mocks__|fixtures|locales|i18n\/locales)\//i
const TEST_OR_FIXTURE_FILE_RE = /\.(?:test|spec|fixture|stories|d)\.[^.]+$/i

export function normalizeSnapshotRelPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '')
}

export function isSkippableForImpact(relPath: string): boolean {
  const normalized = normalizeSnapshotRelPath(relPath)
  const base = path.posix.basename(normalized)
  if (LOCKFILE_BASENAMES.has(base)) {
    return true
  }
  return /\.(?:png|jpe?g|gif|webp|ico|woff2?|ttf|eot|pdf|zip|lock|min\.js|min\.css)$/i.test(base)
}

export function isCodeFileForImpact(relPath: string): boolean {
  const normalized = normalizeSnapshotRelPath(relPath)
  if (!CODE_EXTENSION_RE.test(normalized)) {
    return false
  }
  return !NOISY_IMPACT_DIR_RE.test(normalized) && !TEST_OR_FIXTURE_FILE_RE.test(normalized)
}

export function isNonArchitecturalDiffFile(relPath: string): boolean {
  const normalized = normalizeSnapshotRelPath(relPath)
  if (isSkippableForImpact(normalized)) {
    return true
  }
  const base = path.posix.basename(normalized)
  if (
    base === 'en-runtime-required.json' ||
    /(?:^|\/)i18n\/locales\/[^/]+\.json$/i.test(normalized)
  ) {
    return true
  }
  return /\.(?:md|mdx|txt|snap)$/i.test(base) || /\.(?:test|spec)\.[^.]+$/i.test(base)
}

function extractDiffSectionPath(section: string): string | null {
  const firstLine = section.split(/\r?\n/, 1)[0] ?? ''
  const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(firstLine)
  if (!match) {
    return null
  }
  return normalizeSnapshotRelPath(match[2] === '/dev/null' ? match[1] : match[2])
}

export function filterDiffPatchForArchitecture(rawDiff: string, perFileLimit: number): string {
  if (!rawDiff.trim()) {
    return ''
  }
  const sections = rawDiff.split(/(?=^diff --git )/m).filter((s) => s.trim().length > 0)
  const kept: string[] = []
  for (const section of sections) {
    const filePath = extractDiffSectionPath(section)
    if (filePath && isNonArchitecturalDiffFile(filePath)) {
      continue
    }
    const trimmed =
      section.length > perFileLimit
        ? `${section.slice(0, perFileLimit)}\n... (file diff truncated)`
        : section.trimEnd()
    kept.push(trimmed)
  }
  return kept.join('\n')
}
