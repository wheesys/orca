import type {
  ArchitectureReviewFileStatus,
  ArchitectureReviewSnapshot
} from './architecture-review-types'

export {
  buildFlowMermaidDiagram,
  buildFlowSequenceDiagram
} from './architecture-review-flow-mermaid'

const MAX_CHANGED_MODULES = 8
const MAX_TIER_MODULES = 6
const MAX_FOCUS_NEIGHBORS = 6
const MAX_LABEL_LENGTH = 72

export type ImpactMermaidLabels = {
  upstream?: string
  changed?: string
  downstream?: string
  more?: (count: number) => string
  filesCount?: (count: number) => string
  refsCount?: (count: number) => string
  statusTags?: Partial<Record<ArchitectureReviewFileStatus, string>>
}

export function sanitizeMermaidLabel(text: string): string {
  const cleaned = text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/["`[\](){}<>#;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) {
    return 'node'
  }
  return cleaned.length > MAX_LABEL_LENGTH ? `${cleaned.slice(0, MAX_LABEL_LENGTH - 1)}…` : cleaned
}

export function sanitizeSequenceMessage(text: string): string {
  return sanitizeMermaidLabel(text.replaceAll(':', ' - '))
}

export function shortPathLabel(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length <= 2) {
    return normalized
  }
  return `…/${parts.slice(-2).join('/')}`
}

export function deriveModuleBucket(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\.\//, '')
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length <= 1) {
    return '(root)'
  }
  const dirParts = parts.slice(0, -1)
  if (
    dirParts.length >= 2 &&
    (dirParts[0] === 'src' || dirParts[0] === 'packages' || dirParts[0] === 'apps')
  ) {
    dirParts.shift()
  }
  if (dirParts[0] === 'renderer' && dirParts[1] === 'src') {
    dirParts.splice(1, 1)
  }
  if (dirParts[0] === 'renderer' && dirParts[1] === 'components' && dirParts.length >= 3) {
    dirParts.splice(1, 1)
  }
  return dirParts.slice(0, 2).join('/') || '(root)'
}

function isInternalTarget(kind: 'relative' | 'package' | 'alias', target: string): boolean {
  return (
    kind === 'relative' || kind === 'alias' || target.startsWith('@/') || target.startsWith('~/')
  )
}

export function buildImpactMermaidDiagram(
  snapshot: ArchitectureReviewSnapshot,
  labels?: ImpactMermaidLabels
): string | null {
  if (snapshot.changedFiles.length === 0) {
    return null
  }

  const upstreamTitle = sanitizeMermaidLabel(labels?.upstream ?? 'Upstream Modules')
  const changedTitle = sanitizeMermaidLabel(labels?.changed ?? 'Changed Modules')
  const downstreamTitle = sanitizeMermaidLabel(labels?.downstream ?? 'Downstream Modules')
  const formatMore = labels?.more ?? ((count: number) => `+${count} more`)
  const formatFilesCount = labels?.filesCount ?? ((count: number) => `${count} files`)
  const formatRefsCount = labels?.refsCount ?? ((count: number) => `${count} refs`)

  const changedModuleCounts = new Map<string, number>()
  const moduleOfFile = new Map<string, string>()
  for (const file of snapshot.changedFiles) {
    const mod = deriveModuleBucket(file.path)
    moduleOfFile.set(file.path, mod)
    changedModuleCounts.set(mod, (changedModuleCounts.get(mod) ?? 0) + 1)
  }

  const changedModulesSorted = Array.from(changedModuleCounts.entries()).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  )
  const changedModules = changedModulesSorted.slice(0, MAX_CHANGED_MODULES)
  const changedModuleSet = new Set(changedModules.map(([mod]) => mod))

  const upstreamCounts = new Map<string, number>()
  const internalModuleEdges: { fromMod: string; toMod: string }[] = []
  for (const edge of snapshot.upstreamEdges) {
    if (!isInternalTarget(edge.kind, edge.target)) {
      continue
    }
    const targetPath = edge.resolvedPath ?? edge.target
    const upMod = deriveModuleBucket(targetPath)
    const toMod = moduleOfFile.get(edge.fromFile) ?? deriveModuleBucket(edge.fromFile)
    if (upMod === toMod) {
      continue
    }
    internalModuleEdges.push({ fromMod: upMod, toMod })
    if (!changedModuleSet.has(upMod)) {
      upstreamCounts.set(upMod, (upstreamCounts.get(upMod) ?? 0) + 1)
    }
  }

  const upstreamModules = Array.from(upstreamCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_TIER_MODULES)

  const downstreamCounts = new Map<string, number>()
  for (const ref of snapshot.downstreamRefs) {
    const downMod = deriveModuleBucket(ref.referencedByFile)
    const fromMod = moduleOfFile.get(ref.targetFile) ?? deriveModuleBucket(ref.targetFile)
    if (downMod === fromMod) {
      continue
    }
    internalModuleEdges.push({ fromMod, toMod: downMod })
    if (!changedModuleSet.has(downMod)) {
      downstreamCounts.set(downMod, (downstreamCounts.get(downMod) ?? 0) + 1)
    }
  }

  const downstreamModules = Array.from(downstreamCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_TIER_MODULES)

  const lines: string[] = ['flowchart TD']
  const nodeIdByModule = new Map<string, string>()

  if (upstreamModules.length > 0) {
    lines.push(`  subgraph Upstream["${upstreamTitle}"]`)
    upstreamModules.forEach(([mod], index) => {
      const id = `u${index}`
      nodeIdByModule.set(mod, id)
      lines.push(`    ${id}["${sanitizeMermaidLabel(mod)}"]`)
    })
    if (upstreamCounts.size > upstreamModules.length) {
      lines.push(
        `    u_more["${sanitizeMermaidLabel(formatMore(upstreamCounts.size - upstreamModules.length))}"]`
      )
    }
    lines.push('  end')
  }

  lines.push(`  subgraph Changed["${changedTitle}"]`)
  changedModules.forEach(([mod, count], index) => {
    const id = `c${index}`
    nodeIdByModule.set(mod, id)
    lines.push(`    ${id}["${sanitizeMermaidLabel(`${mod} · ${formatFilesCount(count)}`)}"]`)
  })
  if (changedModulesSorted.length > changedModules.length) {
    lines.push(
      `    c_more["${sanitizeMermaidLabel(formatMore(changedModulesSorted.length - changedModules.length))}"]`
    )
  }
  lines.push('  end')

  if (downstreamModules.length > 0) {
    lines.push(`  subgraph Downstream["${downstreamTitle}"]`)
    downstreamModules.forEach(([mod, count], index) => {
      const id = `d${index}`
      nodeIdByModule.set(mod, id)
      lines.push(`    ${id}["${sanitizeMermaidLabel(`${mod} · ${formatRefsCount(count)}`)}"]`)
    })
    if (downstreamCounts.size > downstreamModules.length) {
      lines.push(
        `    d_more["${sanitizeMermaidLabel(formatMore(downstreamCounts.size - downstreamModules.length))}"]`
      )
    }
    lines.push('  end')
  }

  const emittedEdges = new Set<string>()
  for (const { fromMod, toMod } of internalModuleEdges) {
    const fromId = nodeIdByModule.get(fromMod)
    const toId = nodeIdByModule.get(toMod)
    if (fromId && toId && fromId !== toId) {
      const key = `${fromId}->${toId}`
      if (!emittedEdges.has(key)) {
        emittedEdges.add(key)
        lines.push(`  ${fromId} --> ${toId}`)
      }
    }
  }

  lines.push('  classDef changedNode stroke-width:2px')
  for (const [mod] of changedModules) {
    const id = nodeIdByModule.get(mod)
    if (id) {
      lines.push(`  class ${id} changedNode`)
    }
  }

  return lines.join('\n')
}

export function buildFocusedFileMermaidDiagram(
  snapshot: ArchitectureReviewSnapshot,
  focusedFilePath: string,
  labels?: ImpactMermaidLabels
): string | null {
  const focused = snapshot.changedFiles.find((file) => file.path === focusedFilePath)
  if (!focused) {
    return null
  }

  const upstreamTitle = sanitizeMermaidLabel(labels?.upstream ?? 'Upstream Dependencies')
  const downstreamTitle = sanitizeMermaidLabel(labels?.downstream ?? 'Downstream Dependents')
  const formatMore = labels?.more ?? ((count: number) => `+${count} more`)

  const internalUpstream: string[] = []
  const fallbackUpstream: string[] = []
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
    if (isInternalTarget(edge.kind, edge.target)) {
      internalUpstream.push(label)
    } else {
      fallbackUpstream.push(label)
    }
  }
  const allUpstream = internalUpstream.length > 0 ? internalUpstream : fallbackUpstream
  const upstreamLimited = allUpstream.slice(0, MAX_FOCUS_NEIGHBORS)

  const downstreamUnique: string[] = []
  const seenDown = new Set<string>()
  for (const ref of snapshot.downstreamRefs) {
    if (ref.targetFile === focusedFilePath && !seenDown.has(ref.referencedByFile)) {
      seenDown.add(ref.referencedByFile)
      downstreamUnique.push(ref.referencedByFile)
    }
  }
  const downstreamLimited = downstreamUnique.slice(0, MAX_FOCUS_NEIGHBORS)

  const lines: string[] = ['flowchart TD']
  const statusTag = labels?.statusTags?.[focused.status] ?? focused.status[0]?.toUpperCase() ?? 'M'

  if (upstreamLimited.length > 0) {
    lines.push(`  subgraph Upstream["${upstreamTitle}"]`)
    upstreamLimited.forEach((target, index) => {
      lines.push(`    u${index}["${sanitizeMermaidLabel(shortPathLabel(target))}"]`)
    })
    if (allUpstream.length > upstreamLimited.length) {
      lines.push(
        `    u_more["${sanitizeMermaidLabel(formatMore(allUpstream.length - upstreamLimited.length))}"]`
      )
    }
    lines.push('  end')
  }

  lines.push(`  center["${sanitizeMermaidLabel(`${statusTag}: ${shortPathLabel(focused.path)}`)}"]`)

  if (downstreamLimited.length > 0) {
    lines.push(`  subgraph Downstream["${downstreamTitle}"]`)
    downstreamLimited.forEach((filePath, index) => {
      lines.push(`    d${index}["${sanitizeMermaidLabel(shortPathLabel(filePath))}"]`)
    })
    if (downstreamUnique.length > downstreamLimited.length) {
      lines.push(
        `    d_more["${sanitizeMermaidLabel(formatMore(downstreamUnique.length - downstreamLimited.length))}"]`
      )
    }
    lines.push('  end')
  }

  upstreamLimited.forEach((_, index) => {
    lines.push(`  u${index} --> center`)
  })
  downstreamLimited.forEach((_, index) => {
    lines.push(`  center --> d${index}`)
  })

  lines.push('  classDef changedNode stroke-width:2.5px')
  lines.push('  class center changedNode')
  return lines.join('\n')
}
