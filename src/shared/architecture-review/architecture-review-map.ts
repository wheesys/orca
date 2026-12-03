import { deriveModuleBucket } from './architecture-review-mermaid'
import type {
  ArchitectureReviewFileChange,
  ArchitectureReviewSnapshot
} from './architecture-review-types'

const MAX_VISIBLE_CHANGED_MODULES = 10
const MAX_VISIBLE_TIER_MODULES = 8
const MAX_FOCUS_ITEMS = 8

export type ArchitectureMapUpstreamNode = {
  id: string
  edgeCount: number
  connectedChangedModules: string[]
  samplePath?: string
}

export type ArchitectureMapChangedModuleNode = {
  id: string
  fileCount: number
  additions: number
  deletions: number
  files: ArchitectureReviewFileChange[]
  upstreamModules: string[]
  downstreamModules: string[]
}

export type ArchitectureMapDownstreamNode = {
  id: string
  refCount: number
  fileCount: number
  connectedChangedModules: string[]
  topRef: { file: string; line: number }
}

export type ArchitectureMapModuleNode =
  | ArchitectureMapUpstreamNode
  | ArchitectureMapChangedModuleNode
  | ArchitectureMapDownstreamNode

export type ArchitectureMapData = {
  upstreamModules: ArchitectureMapUpstreamNode[]
  hiddenUpstreamCount: number
  totalUpstreamEdges: number
  changedModules: ArchitectureMapChangedModuleNode[]
  hiddenChangedCount: number
  downstreamModules: ArchitectureMapDownstreamNode[]
  hiddenDownstreamCount: number
  totalDownstreamRefs: number
}

export type FocusedFileMapData = {
  focused: ArchitectureReviewFileChange
  upstream: { label: string; resolvedPath?: string }[]
  hiddenUpstreamCount: number
  downstream: { file: string; line: number; matchedText: string }[]
  hiddenDownstreamCount: number
}

function isInternalImport(kind: 'relative' | 'package' | 'alias', target: string): boolean {
  return (
    kind === 'relative' || kind === 'alias' || target.startsWith('@/') || target.startsWith('~/')
  )
}

export function buildArchitectureImpactMap(
  snapshot: ArchitectureReviewSnapshot
): ArchitectureMapData | null {
  if (snapshot.changedFiles.length === 0) {
    return null
  }

  const moduleOfFile = new Map<string, string>()
  const changedByModule = new Map<
    string,
    {
      files: ArchitectureReviewFileChange[]
      additions: number
      deletions: number
      upstreamModules: Set<string>
      downstreamModules: Set<string>
    }
  >()

  for (const file of snapshot.changedFiles) {
    const mod = deriveModuleBucket(file.path)
    moduleOfFile.set(file.path, mod)
    const entry = changedByModule.get(mod)
    if (entry) {
      entry.files.push(file)
      entry.additions += file.additions
      entry.deletions += file.deletions
    } else {
      changedByModule.set(mod, {
        files: [file],
        additions: file.additions,
        deletions: file.deletions,
        upstreamModules: new Set(),
        downstreamModules: new Set()
      })
    }
  }

  const allChangedModuleSet = new Set(changedByModule.keys())

  const upstreamMap = new Map<
    string,
    { edgeCount: number; connectedChanged: Set<string>; samplePath?: string }
  >()
  let totalUpstreamEdges = 0

  for (const edge of snapshot.upstreamEdges) {
    if (!isInternalImport(edge.kind, edge.target)) {
      continue
    }
    const targetPath = edge.resolvedPath ?? edge.target
    const upMod = deriveModuleBucket(targetPath)
    const changedMod = moduleOfFile.get(edge.fromFile) ?? deriveModuleBucket(edge.fromFile)
    if (upMod === changedMod || allChangedModuleSet.has(upMod)) {
      continue
    }
    totalUpstreamEdges += 1
    changedByModule.get(changedMod)?.upstreamModules.add(upMod)

    const existing = upstreamMap.get(upMod)
    if (existing) {
      existing.edgeCount += 1
      existing.connectedChanged.add(changedMod)
      if (!existing.samplePath && edge.resolvedPath) {
        existing.samplePath = edge.resolvedPath
      }
    } else {
      upstreamMap.set(upMod, {
        edgeCount: 1,
        connectedChanged: new Set([changedMod]),
        ...(edge.resolvedPath ? { samplePath: edge.resolvedPath } : {})
      })
    }
  }

  const downstreamMap = new Map<
    string,
    {
      refCount: number
      files: Set<string>
      connectedChanged: Set<string>
      topRef: { file: string; line: number }
    }
  >()
  let totalDownstreamRefs = 0

  for (const ref of snapshot.downstreamRefs) {
    const downMod = deriveModuleBucket(ref.referencedByFile)
    const changedMod = moduleOfFile.get(ref.targetFile) ?? deriveModuleBucket(ref.targetFile)
    if (downMod === changedMod || allChangedModuleSet.has(downMod)) {
      continue
    }
    totalDownstreamRefs += 1
    changedByModule.get(changedMod)?.downstreamModules.add(downMod)

    const existing = downstreamMap.get(downMod)
    if (existing) {
      existing.refCount += 1
      existing.files.add(ref.referencedByFile)
      existing.connectedChanged.add(changedMod)
    } else {
      downstreamMap.set(downMod, {
        refCount: 1,
        files: new Set([ref.referencedByFile]),
        connectedChanged: new Set([changedMod]),
        topRef: { file: ref.referencedByFile, line: ref.line }
      })
    }
  }

  const allChangedSorted: ArchitectureMapChangedModuleNode[] = Array.from(changedByModule.entries())
    .map(([id, data]) => ({
      id,
      fileCount: data.files.length,
      additions: data.additions,
      deletions: data.deletions,
      files: data.files,
      upstreamModules: Array.from(data.upstreamModules).sort(),
      downstreamModules: Array.from(data.downstreamModules).sort()
    }))
    .sort((a, b) => b.fileCount - a.fileCount || a.id.localeCompare(b.id))

  const changedModules = allChangedSorted.slice(0, MAX_VISIBLE_CHANGED_MODULES)

  const allUpstreamSorted: ArchitectureMapUpstreamNode[] = Array.from(upstreamMap.entries())
    .map(([id, data]) => ({
      id,
      edgeCount: data.edgeCount,
      connectedChangedModules: Array.from(data.connectedChanged).sort(),
      ...(data.samplePath ? { samplePath: data.samplePath } : {})
    }))
    .sort((a, b) => b.edgeCount - a.edgeCount || a.id.localeCompare(b.id))

  const upstreamModules = allUpstreamSorted.slice(0, MAX_VISIBLE_TIER_MODULES)

  const allDownstreamSorted: ArchitectureMapDownstreamNode[] = Array.from(downstreamMap.entries())
    .map(([id, data]) => ({
      id,
      refCount: data.refCount,
      fileCount: data.files.size,
      connectedChangedModules: Array.from(data.connectedChanged).sort(),
      topRef: data.topRef
    }))
    .sort((a, b) => b.refCount - a.refCount || a.id.localeCompare(b.id))

  const downstreamModules = allDownstreamSorted.slice(0, MAX_VISIBLE_TIER_MODULES)

  return {
    upstreamModules,
    hiddenUpstreamCount: Math.max(0, allUpstreamSorted.length - upstreamModules.length),
    totalUpstreamEdges,
    changedModules,
    hiddenChangedCount: Math.max(0, allChangedSorted.length - changedModules.length),
    downstreamModules,
    hiddenDownstreamCount: Math.max(0, allDownstreamSorted.length - downstreamModules.length),
    totalDownstreamRefs
  }
}

export function buildFocusedFileMap(
  snapshot: ArchitectureReviewSnapshot,
  focusedFilePath: string
): FocusedFileMapData | null {
  const focused = snapshot.changedFiles.find((file) => file.path === focusedFilePath)
  if (!focused) {
    return null
  }

  const internalUpstream: { label: string; resolvedPath?: string }[] = []
  const fallbackUpstream: { label: string; resolvedPath?: string }[] = []
  const seenUp = new Set<string>()

  for (const edge of snapshot.upstreamEdges) {
    if (edge.fromFile !== focusedFilePath) {
      continue
    }
    const label = edge.resolvedPath ?? edge.target
    if (seenUp.has(label)) {
      continue
    }
    seenUp.add(label)
    const entry = edge.resolvedPath ? { label, resolvedPath: edge.resolvedPath } : { label }
    if (isInternalImport(edge.kind, edge.target)) {
      internalUpstream.push(entry)
    } else {
      fallbackUpstream.push(entry)
    }
  }

  const allUpstream = internalUpstream.length > 0 ? internalUpstream : fallbackUpstream
  const upstream = allUpstream.slice(0, MAX_FOCUS_ITEMS)

  const allDownstream: { file: string; line: number; matchedText: string }[] = []
  const seenDown = new Set<string>()
  for (const ref of snapshot.downstreamRefs) {
    if (ref.targetFile === focusedFilePath && !seenDown.has(ref.referencedByFile)) {
      seenDown.add(ref.referencedByFile)
      allDownstream.push({
        file: ref.referencedByFile,
        line: ref.line,
        matchedText: ref.matchedText
      })
    }
  }

  const downstream = allDownstream.slice(0, MAX_FOCUS_ITEMS)

  return {
    focused,
    upstream,
    hiddenUpstreamCount: Math.max(0, allUpstream.length - upstream.length),
    downstream,
    hiddenDownstreamCount: Math.max(0, allDownstream.length - downstream.length)
  }
}
