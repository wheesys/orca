import type { ArchitectureReviewGlobalEdge } from './architecture-review-types'

const MAX_CYCLE_LENGTH = 5

function canonicalizeCycle(cycle: readonly string[]): string[] {
  let minIdx = 0
  for (let i = 1; i < cycle.length; i += 1) {
    if (cycle[i].localeCompare(cycle[minIdx]) < 0) {
      minIdx = i
    }
  }
  return [...cycle.slice(minIdx), ...cycle.slice(0, minIdx)]
}

export function detectModuleCycles(
  edges: readonly ArchitectureReviewGlobalEdge[],
  maxCycles = 8
): string[][] {
  const adjacency = new Map<string, string[]>()
  for (const edge of edges) {
    if (edge.fromModule === edge.toModule) {
      continue
    }
    const targets = adjacency.get(edge.fromModule)
    if (targets) {
      targets.push(edge.toModule)
    } else {
      adjacency.set(edge.fromModule, [edge.toModule])
    }
  }
  for (const targets of adjacency.values()) {
    targets.sort()
  }

  const seenKeys = new Set<string>()
  const cycles: string[][] = []
  const nodes = Array.from(adjacency.keys()).sort()

  for (const start of nodes) {
    if (cycles.length >= maxCycles) {
      break
    }
    const pathStack: string[] = [start]
    const inPath = new Set<string>([start])

    const dfs = (current: string): void => {
      if (cycles.length >= maxCycles || pathStack.length > MAX_CYCLE_LENGTH) {
        return
      }
      const neighbors = adjacency.get(current) ?? []
      for (const next of neighbors) {
        if (cycles.length >= maxCycles) {
          return
        }
        if (next === start && pathStack.length >= 2) {
          const canonical = canonicalizeCycle(pathStack)
          const key = canonical.join('->')
          if (!seenKeys.has(key)) {
            seenKeys.add(key)
            cycles.push([...canonical, canonical[0]])
          }
          continue
        }
        if (next.localeCompare(start) <= 0 || inPath.has(next)) {
          continue
        }
        if (pathStack.length < MAX_CYCLE_LENGTH) {
          inPath.add(next)
          pathStack.push(next)
          dfs(next)
          pathStack.pop()
          inPath.delete(next)
        }
      }
    }

    dfs(start)
  }

  return cycles
}
