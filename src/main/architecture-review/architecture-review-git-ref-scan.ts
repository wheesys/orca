import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import type { GitExecOptions } from '../git/command-runner/git-exec-options'
import { runBundledRipgrepTextSearch } from '../ripgrep/bundled-ripgrep-text-search'
import { normalizeSnapshotRelPath } from './architecture-review-path-filters'

export type LocalGitOptions = Omit<GitExecOptions, 'cwd'>

export async function readImpactSourceContent(input: {
  worktreePath: string
  ref?: string
  filePath: string
  maxBytes: number
  gitOptions?: LocalGitOptions
  signal?: AbortSignal
}): Promise<string | null> {
  if (!input.ref) {
    try {
      const absPath = path.join(input.worktreePath, input.filePath)
      const info = await stat(absPath)
      if (!info.isFile() || info.size > input.maxBytes) {
        return null
      }
      return await readFile(absPath, 'utf8')
    } catch {
      return null
    }
  }
  try {
    const { stdout } = await gitExecFileAsync(['show', `${input.ref}:${input.filePath}`], {
      cwd: input.worktreePath,
      ...input.gitOptions,
      maxBuffer: Math.max(input.maxBytes * 2, 2 * 1024 * 1024),
      signal: input.signal
    })
    return Buffer.byteLength(stdout, 'utf8') <= input.maxBytes ? stdout : null
  } catch {
    return null
  }
}

export async function resolveImpactRelativeTarget(input: {
  worktreePath: string
  ref?: string
  fromFile: string
  importTarget: string
  suffixes: readonly string[]
  gitOptions?: LocalGitOptions
  signal?: AbortSignal
}): Promise<string | undefined> {
  const fromDir = path.posix.dirname(normalizeSnapshotRelPath(input.fromFile))
  const joined = path.posix.normalize(path.posix.join(fromDir, input.importTarget))
  if (joined.startsWith('..')) {
    return undefined
  }
  const candidates = input.suffixes.map((suffix) => `${joined}${suffix}`)
  if (!input.ref) {
    for (const candidateRel of candidates) {
      try {
        const info = await stat(path.join(input.worktreePath, candidateRel))
        if (info.isFile()) {
          return candidateRel
        }
      } catch {
        // Ignore missing candidates.
      }
    }
    return undefined
  }
  try {
    const { stdout } = await gitExecFileAsync(
      ['ls-tree', '--name-only', input.ref, '--', ...candidates],
      {
        cwd: input.worktreePath,
        ...input.gitOptions,
        maxBuffer: 256 * 1024,
        signal: input.signal
      }
    )
    const found = new Set(
      stdout
        .split(/\r?\n/)
        .map((line) => normalizeSnapshotRelPath(line.trim()))
        .filter(Boolean)
    )
    return candidates.find((candidate) => found.has(candidate))
  } catch {
    return undefined
  }
}

export async function searchImpactDownstreamMatches(input: {
  worktreePath: string
  ref?: string
  query: string
  wholeWord: boolean
  maxResults?: number
  gitOptions?: LocalGitOptions
  wslDistro?: string
  signal?: AbortSignal
}): Promise<GitGrepSearchResult | null> {
  if (!input.ref) {
    return await runBundledRipgrepTextSearch({
      options: {
        query: input.query,
        rootPath: input.worktreePath,
        caseSensitive: true,
        wholeWord: input.wholeWord,
        maxResults: input.maxResults ?? 40
      },
      rootPath: input.worktreePath,
      resultRootPath: input.worktreePath,
      wslDistro: input.wslDistro,
      signal: input.signal,
      onSpawn: () => () => {}
    })
  }
  return await searchDownstreamInGitRef({
    worktreePath: input.worktreePath,
    ref: input.ref,
    query: input.query,
    wholeWord: input.wholeWord,
    maxResults: input.maxResults,
    gitOptions: input.gitOptions,
    signal: input.signal
  })
}

export type GitGrepSearchResult = {
  files: {
    relativePath: string
    filePath: string
    matches: { line: number; lineContent: string }[]
  }[]
}

export async function searchDownstreamInGitRef(input: {
  worktreePath: string
  ref: string
  query: string
  wholeWord: boolean
  maxResults?: number
  gitOptions?: LocalGitOptions
  signal?: AbortSignal
}): Promise<GitGrepSearchResult | null> {
  const args = [
    'grep',
    '-n',
    '-I',
    '-F',
    ...(input.wholeWord ? ['-w'] : []),
    '--',
    input.query,
    input.ref
  ]
  try {
    const { stdout } = await gitExecFileAsync(args, {
      cwd: input.worktreePath,
      ...input.gitOptions,
      maxBuffer: 4 * 1024 * 1024,
      signal: input.signal
    })
    return parseGitGrepOutput(stdout, input.ref, input.maxResults ?? 40)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 1) {
      return { files: [] }
    }
    return null
  }
}

function parseGitGrepOutput(stdout: string, ref: string, maxMatches: number): GitGrepSearchResult {
  const byFile = new Map<string, { line: number; lineContent: string }[]>()
  const prefix = `${ref}:`
  let total = 0

  for (const rawLine of stdout.split(/\r?\n/)) {
    if (!rawLine || total >= maxMatches) {
      break
    }
    const withoutRef = rawLine.startsWith(prefix) ? rawLine.slice(prefix.length) : rawLine
    const match = /^([^:]+):(\d+):(.*)$/.exec(withoutRef)
    if (!match) {
      continue
    }
    const relPath = normalizeSnapshotRelPath(match[1])
    const lineNum = Number.parseInt(match[2], 10)
    if (!relPath || !Number.isFinite(lineNum) || lineNum <= 0) {
      continue
    }
    const list = byFile.get(relPath)
    const entry = { line: lineNum, lineContent: match[3] ?? '' }
    if (list) {
      list.push(entry)
    } else {
      byFile.set(relPath, [entry])
    }
    total += 1
  }

  return {
    files: Array.from(byFile.entries()).map(([relativePath, matches]) => ({
      relativePath,
      filePath: relativePath,
      matches
    }))
  }
}
