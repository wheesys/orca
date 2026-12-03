import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import {
  buildGlobalArchitectureScan,
  sampleFilesEvenlyByModule
} from '../../shared/architecture-review/architecture-review-global-graph'
import { formatGlobalScanDigest } from '../../shared/architecture-review/architecture-review-global-prompt'
import type { ArchitectureReviewSnapshot } from '../../shared/architecture-review/architecture-review-types'
import { extractImportsAndExports } from '../../shared/architecture-review/import-export-extractor'
import {
  MAX_DIFF_PATCH_CHARS,
  computeSnapshotFingerprint,
  runGitSafe
} from './architecture-review-git-diff'
import type { LocalGitOptions } from './architecture-review-git-ref-scan'
import { runWithConcurrency } from './architecture-review-impact-scan'
import {
  isCodeFileForImpact,
  isSkippableForImpact,
  normalizeSnapshotRelPath
} from './architecture-review-path-filters'

const MAX_GLOBAL_SCAN_FILES = 1500
const SCAN_CONCURRENCY = 16
const MAX_FILE_BYTES = 256 * 1024
const MAX_WALK_ENTRIES = 25_000
const MAX_MANIFEST_PATHS = 12
const MAX_MANIFEST_SNIPPETS = 6
const MAX_MANIFEST_SNIPPET_CHARS = 1200

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'out',
  'build',
  '.next',
  '.nuxt',
  '.cache',
  '.tmp',
  '.build',
  'target',
  'vendor',
  '.venv',
  'venv',
  'coverage',
  '__pycache__'
])

const MANIFEST_BASENAMES = new Set([
  'package.json',
  'pnpm-workspace.yaml',
  'Cargo.toml',
  'go.mod',
  'pyproject.toml',
  'tsconfig.json',
  'pom.xml',
  'build.gradle',
  'Dockerfile'
])

const IMPORT_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '/index.ts',
  '/index.tsx',
  '/index.js',
  '/index.jsx',
  '.py',
  '.go',
  '.rs'
]

async function walkDirectoryFiles(rootDir: string, signal?: AbortSignal): Promise<string[]> {
  const files: string[] = []
  const queue: string[] = ['']
  while (queue.length > 0 && files.length < MAX_WALK_ENTRIES) {
    if (signal?.aborted) {
      throw new Error('Global architecture scan aborted.')
    }
    const relDir = queue.shift()!
    const absDir = relDir ? path.join(rootDir, ...relDir.split('/')) : rootDir
    let entries
    try {
      entries = await readdir(absDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (files.length >= MAX_WALK_ENTRIES) {
        break
      }
      if (entry.isSymbolicLink()) {
        continue
      }
      const nextRel = relDir ? `${relDir}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
          queue.push(nextRel)
        }
      } else if (entry.isFile()) {
        files.push(normalizeSnapshotRelPath(nextRel))
      }
    }
  }
  return files
}

async function listWorkspaceFiles(
  worktreePath: string,
  gitOptions: LocalGitOptions,
  signal?: AbortSignal
): Promise<string[]> {
  const lsRaw = await runGitSafe(
    worktreePath,
    gitOptions,
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    signal
  )
  if (lsRaw !== null) {
    return lsRaw
      .split('\0')
      .filter((entry) => entry.length > 0)
      .map(normalizeSnapshotRelPath)
  }
  return walkDirectoryFiles(worktreePath, signal)
}

function matchInFileSet(candidateBase: string, allFileSet: ReadonlySet<string>): string | null {
  for (const suffix of IMPORT_SUFFIXES) {
    const candidate = `${candidateBase}${suffix}`
    if (allFileSet.has(candidate)) {
      return candidate
    }
  }
  if (candidateBase.endsWith('.js') || candidateBase.endsWith('.jsx')) {
    const stem = candidateBase.slice(0, -path.posix.extname(candidateBase).length)
    for (const ext of ['.ts', '.tsx', '.mts', '.cts']) {
      if (allFileSet.has(`${stem}${ext}`)) {
        return `${stem}${ext}`
      }
    }
  }
  return null
}

function resolveImportPath(
  fromFile: string,
  rawTarget: string,
  allFileSet: ReadonlySet<string>
): string | null {
  const cleanTarget = rawTarget.split('?')[0]?.split('#')[0] ?? ''
  if (!cleanTarget) {
    return null
  }
  if (cleanTarget.startsWith('.')) {
    const joined = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), cleanTarget))
    if (!joined.startsWith('..')) {
      return matchInFileSet(joined, allFileSet)
    }
    return null
  }
  if (cleanTarget.startsWith('@/') || cleanTarget.startsWith('~/')) {
    const rest = cleanTarget.slice(2)
    for (const prefix of ['src/renderer/src/', 'src/', '']) {
      const hit = matchInFileSet(`${prefix}${rest}`, allFileSet)
      if (hit) {
        return hit
      }
    }
  }
  return null
}

export async function collectGlobalArchitectureReviewSnapshot(input: {
  worktreePath: string
  gitOptions: LocalGitOptions
  signal?: AbortSignal
}): Promise<ArchitectureReviewSnapshot> {
  const { worktreePath, gitOptions, signal } = input
  const [allFiles, branchRaw, headOidRaw] = await Promise.all([
    listWorkspaceFiles(worktreePath, gitOptions, signal),
    runGitSafe(worktreePath, gitOptions, ['rev-parse', '--abbrev-ref', 'HEAD'], signal),
    runGitSafe(worktreePath, gitOptions, ['rev-parse', 'HEAD'], signal)
  ])

  const branch = branchRaw?.trim() && branchRaw.trim() !== 'HEAD' ? branchRaw.trim() : null
  const headOid = headOidRaw?.trim() || null
  const allFileSet = new Set(allFiles)

  const manifests = allFiles
    .filter((filePath) => MANIFEST_BASENAMES.has(path.posix.basename(filePath)))
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))
    .slice(0, MAX_MANIFEST_PATHS)

  const codeFiles = allFiles.filter(
    (filePath) => !isSkippableForImpact(filePath) && isCodeFileForImpact(filePath)
  )
  const { selected, truncated } = sampleFilesEvenlyByModule(codeFiles, MAX_GLOBAL_SCAN_FILES)

  const scannedMaybe = await runWithConcurrency(selected, SCAN_CONCURRENCY, async (relPath) => {
    if (signal?.aborted) {
      return null
    }
    const absPath = path.join(worktreePath, ...relPath.split('/'))
    try {
      const info = await stat(absPath)
      if (!info.isFile() || info.size > MAX_FILE_BYTES) {
        return null
      }
      const content = await readFile(absPath, 'utf8')
      const lines = content.split(/\r?\n/).length
      const { imports, exportedSymbols } = extractImportsAndExports(relPath, content)
      const resolvedImports = imports
        .map((target) => resolveImportPath(relPath, target, allFileSet))
        .filter((resolved): resolved is string => Boolean(resolved))
      return {
        path: relPath,
        lines,
        exportCount: exportedSymbols.length,
        resolvedImports
      }
    } catch {
      return null
    }
  })

  const scannedFiles = scannedMaybe.filter(
    (item): item is NonNullable<typeof item> => item !== null
  )
  const manifestSnippetsRaw = await Promise.all(
    manifests.slice(0, MAX_MANIFEST_SNIPPETS).map(async (manifestPath) => {
      try {
        const raw = await readFile(path.join(worktreePath, ...manifestPath.split('/')), 'utf8')
        return { path: manifestPath, excerpt: raw.trim().slice(0, MAX_MANIFEST_SNIPPET_CHARS) }
      } catch {
        return null
      }
    })
  )
  const manifestSnippets = manifestSnippetsRaw.filter((item): item is NonNullable<typeof item> =>
    Boolean(item?.excerpt)
  )

  const globalScan = buildGlobalArchitectureScan({
    totalFiles: allFiles.length,
    truncated,
    manifests,
    scannedFiles
  })
  const digest = formatGlobalScanDigest(globalScan, manifestSnippets)
  const fingerprint = computeSnapshotFingerprint([
    'global',
    branch ?? '',
    headOid ?? '',
    String(globalScan.totalFiles),
    String(globalScan.totalLines),
    JSON.stringify(globalScan.modules.map((m) => [m.id, m.fileCount, m.fanIn, m.fanOut]))
  ])

  return {
    scope: 'global',
    worktreePath,
    branch,
    baseRef: branch ?? 'workspace',
    globalScan,
    fingerprint,
    collectedAt: new Date().toISOString(),
    changedFiles: [],
    upstreamEdges: [],
    downstreamRefs: [],
    truncatedDiff: globalScan.truncated,
    diffBudgetChars: MAX_DIFF_PATCH_CHARS,
    diffPatch: digest
  }
}
