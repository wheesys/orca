import path from 'node:path'
import { extractImportsAndExports } from '../../shared/architecture-review/import-export-extractor'
import type {
  ArchitectureReviewDownstreamRef,
  ArchitectureReviewFileChange,
  ArchitectureReviewUpstreamEdge
} from '../../shared/architecture-review/architecture-review-types'
import {
  readImpactSourceContent,
  resolveImpactRelativeTarget,
  searchImpactDownstreamMatches,
  type LocalGitOptions
} from './architecture-review-git-ref-scan'
import {
  isCodeFileForImpact,
  isSkippableForImpact,
  normalizeSnapshotRelPath
} from './architecture-review-path-filters'

const MAX_SOURCE_READ_BYTES = 512 * 1024
const MAX_ANALYZED_FILES = 40
const MAX_RIPGREP_QUERIES = 20
const RIPGREP_CONCURRENCY = 4
const MAX_DOWNSTREAM_REFS = 150

const GENERIC_MODULE_STEMS = new Set([
  'index',
  'types',
  'type',
  'constants',
  'styles',
  'style',
  'main',
  'mod',
  'lib',
  'init'
])

const GENERIC_EXPORT_SYMBOLS = new Set([
  'default',
  'render',
  'create',
  'update',
  'delete',
  'status',
  'config',
  'options',
  'props',
  'state',
  'types',
  'labels',
  'handler',
  'handlers'
])

const COMMENT_ONLY_LINE_RE = /^(?:\/\/|\/\*|\*|#)/
const IMPORT_LIKE_LINE_RE = /\b(?:import|export|from|require|include|use)\b/

const TS_JS_CANDIDATE_SUFFIXES = [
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
  '/index.jsx'
]

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = []
  let index = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index
      index += 1
      results[current] = await worker(items[current])
    }
  })
  await Promise.all(runners)
  return results
}

type DownstreamQuery = {
  kind: 'path' | 'symbol'
  targetFile: string
  query: string
  wholeWord: boolean
  symbolOrPath: string
}

export async function collectImpactEdgesAndRefs(input: {
  worktreePath: string
  changedFiles: readonly ArchitectureReviewFileChange[]
  targetRef?: string
  gitOptions?: LocalGitOptions
  wslDistro?: string
  signal?: AbortSignal
}): Promise<{
  upstreamEdges: ArchitectureReviewUpstreamEdge[]
  downstreamRefs: ArchitectureReviewDownstreamRef[]
}> {
  const { worktreePath, changedFiles, targetRef, gitOptions, wslDistro, signal } = input
  const upstreamEdges: ArchitectureReviewUpstreamEdge[] = []
  const downstreamQueries: DownstreamQuery[] = []
  const seenQueries = new Set<string>()
  const changedPathSet = new Set(changedFiles.map((f) => f.path))

  const analyzableFiles = changedFiles
    .filter(
      (file) =>
        file.status !== 'deleted' &&
        !isSkippableForImpact(file.path) &&
        isCodeFileForImpact(file.path)
    )
    .slice(0, MAX_ANALYZED_FILES)

  for (const file of analyzableFiles) {
    const content = await readImpactSourceContent({
      worktreePath,
      ref: targetRef,
      filePath: file.path,
      maxBytes: MAX_SOURCE_READ_BYTES,
      gitOptions,
      signal
    })
    if (content === null) {
      continue
    }

    const { imports, exportedSymbols } = extractImportsAndExports(file.path, content)
    for (const target of imports) {
      const kind: ArchitectureReviewUpstreamEdge['kind'] = target.startsWith('.')
        ? 'relative'
        : target.startsWith('@/') || target.startsWith('~/')
          ? 'alias'
          : 'package'
      const resolvedPath =
        kind === 'relative'
          ? await resolveImpactRelativeTarget({
              worktreePath,
              ref: targetRef,
              fromFile: file.path,
              importTarget: target,
              suffixes: TS_JS_CANDIDATE_SUFFIXES,
              gitOptions,
              signal
            })
          : undefined
      upstreamEdges.push({
        fromFile: file.path,
        target,
        ...(resolvedPath ? { resolvedPath } : {}),
        kind
      })
    }

    const stem = path.posix.basename(file.path, path.posix.extname(file.path))
    if (stem.length >= 6 && !GENERIC_MODULE_STEMS.has(stem.toLowerCase())) {
      const key = `path:${stem}`
      if (!seenQueries.has(key) && downstreamQueries.length < MAX_RIPGREP_QUERIES) {
        seenQueries.add(key)
        downstreamQueries.push({
          kind: 'path',
          targetFile: file.path,
          query: stem,
          wholeWord: false,
          symbolOrPath: stem
        })
      }
    }

    for (const sym of exportedSymbols.slice(0, 3)) {
      if (sym.length < 6 || GENERIC_EXPORT_SYMBOLS.has(sym.toLowerCase())) {
        continue
      }
      const key = `sym:${sym}`
      if (!seenQueries.has(key) && downstreamQueries.length < MAX_RIPGREP_QUERIES) {
        seenQueries.add(key)
        downstreamQueries.push({
          kind: 'symbol',
          targetFile: file.path,
          query: sym,
          wholeWord: true,
          symbolOrPath: sym
        })
      }
    }
  }

  const searchResults = await runWithConcurrency(
    downstreamQueries,
    RIPGREP_CONCURRENCY,
    async (item) => {
      try {
        const result = await searchImpactDownstreamMatches({
          worktreePath,
          ref: targetRef,
          query: item.query,
          wholeWord: item.wholeWord,
          maxResults: 40,
          gitOptions,
          wslDistro,
          signal
        })
        return { item, result }
      } catch {
        return { item, result: null }
      }
    }
  )

  const importRefs: ArchitectureReviewDownstreamRef[] = []
  const symbolRefs: ArchitectureReviewDownstreamRef[] = []
  const seenRefs = new Set<string>()
  for (const { item, result } of searchResults) {
    if (!result) {
      continue
    }
    for (const fileResult of result.files) {
      const refPath = normalizeSnapshotRelPath(fileResult.relativePath || fileResult.filePath)
      if (
        !refPath ||
        refPath === item.targetFile ||
        isSkippableForImpact(refPath) ||
        !isCodeFileForImpact(refPath)
      ) {
        continue
      }
      if (
        changedPathSet.has(refPath) &&
        item.symbolOrPath === path.posix.basename(item.targetFile)
      ) {
        continue
      }
      for (const match of fileResult.matches) {
        const trimmed = match.lineContent.trim()
        if (!trimmed || COMMENT_ONLY_LINE_RE.test(trimmed)) {
          continue
        }
        const isImportLine = IMPORT_LIKE_LINE_RE.test(trimmed)
        if (item.kind === 'path' && !isImportLine && !trimmed.includes(`/${item.query}`)) {
          continue
        }
        const dedupeKey = `${item.targetFile}:${refPath}:${match.line}`
        if (seenRefs.has(dedupeKey)) {
          continue
        }
        seenRefs.add(dedupeKey)
        const refEntry: ArchitectureReviewDownstreamRef = {
          targetFile: item.targetFile,
          referencedByFile: refPath,
          line: match.line,
          matchedText: trimmed.slice(0, 200),
          symbolOrPath: item.symbolOrPath
        }
        if (isImportLine) {
          importRefs.push(refEntry)
        } else {
          symbolRefs.push(refEntry)
        }
      }
    }
  }

  return {
    upstreamEdges,
    downstreamRefs: [...importRefs, ...symbolRefs].slice(0, MAX_DOWNSTREAM_REFS)
  }
}
