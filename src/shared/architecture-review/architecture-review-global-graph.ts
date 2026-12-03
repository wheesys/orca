import { detectModuleCycles } from './architecture-review-global-cycles'
import { deriveModuleBucket } from './architecture-review-mermaid'
import type {
  ArchitectureReviewGlobalEdge,
  ArchitectureReviewGlobalHotspot,
  ArchitectureReviewGlobalKeyFile,
  ArchitectureReviewGlobalModule,
  ArchitectureReviewGlobalScan
} from './architecture-review-types'

export { detectModuleCycles }

const MAX_GLOBAL_MODULES = 32
const MAX_GLOBAL_MODULE_EDGES = 80
const MAX_KEY_FILES_PER_MODULE = 5
const MAX_ENTRYPOINTS = 12
const MAX_HOTSPOTS = 15
const ENTRYPOINT_STEM_RE = /^(?:index|main|app|server|cli|entry)$/i

export type GlobalScannedFileInput = {
  path: string
  lines: number
  exportCount: number
  resolvedImports: string[]
}

export function sampleFilesEvenlyByModule(
  codeFiles: readonly string[],
  limit: number
): { selected: string[]; truncated: boolean } {
  if (codeFiles.length <= limit) {
    return { selected: [...codeFiles].sort((a, b) => a.localeCompare(b)), truncated: false }
  }
  const buckets = new Map<string, string[]>()
  for (const filePath of codeFiles) {
    const mod = deriveModuleBucket(filePath)
    const list = buckets.get(mod)
    if (list) {
      list.push(filePath)
    } else {
      buckets.set(mod, [filePath])
    }
  }
  const queues = Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, files]) =>
      files.sort((a, b) => {
        const depthDiff = a.split('/').length - b.split('/').length
        return depthDiff !== 0 ? depthDiff : a.localeCompare(b)
      })
    )
  const selected: string[] = []
  let round = 0
  while (selected.length < limit) {
    let addedInRound = false
    for (const queue of queues) {
      if (round < queue.length) {
        selected.push(queue[round])
        addedInRound = true
        if (selected.length >= limit) {
          break
        }
      }
    }
    if (!addedInRound) {
      break
    }
    round += 1
  }
  return { selected, truncated: true }
}

export function buildGlobalArchitectureScan(input: {
  totalFiles: number
  truncated: boolean
  manifests: string[]
  scannedFiles: readonly GlobalScannedFileInput[]
}): ArchitectureReviewGlobalScan {
  const fileFanIn = new Map<string, number>()
  const fileFanOut = new Map<string, number>()
  const fileByPath = new Map<string, GlobalScannedFileInput>()

  for (const file of input.scannedFiles) {
    fileByPath.set(file.path, file)
  }

  for (const file of input.scannedFiles) {
    const uniqueTargets = new Set<string>()
    for (const target of file.resolvedImports) {
      if (target !== file.path && fileByPath.has(target)) {
        uniqueTargets.add(target)
      }
    }
    fileFanOut.set(file.path, uniqueTargets.size)
    for (const target of uniqueTargets) {
      fileFanIn.set(target, (fileFanIn.get(target) ?? 0) + 1)
    }
  }

  const moduleBuckets = new Map<
    string,
    {
      files: ArchitectureReviewGlobalKeyFile[]
      totalLines: number
      fanIn: number
      fanOut: number
      upstream: Set<string>
      downstream: Set<string>
    }
  >()

  const getOrCreateBucket = (moduleId: string) => {
    let bucket = moduleBuckets.get(moduleId)
    if (!bucket) {
      bucket = {
        files: [],
        totalLines: 0,
        fanIn: 0,
        fanOut: 0,
        upstream: new Set(),
        downstream: new Set()
      }
      moduleBuckets.set(moduleId, bucket)
    }
    return bucket
  }

  let totalLines = 0
  const moduleEdgeCounts = new Map<string, number>()

  for (const file of input.scannedFiles) {
    const moduleId = deriveModuleBucket(file.path)
    const bucket = getOrCreateBucket(moduleId)
    const inDeg = fileFanIn.get(file.path) ?? 0
    totalLines += file.lines
    bucket.totalLines += file.lines
    bucket.files.push({
      path: file.path,
      lines: file.lines,
      exportCount: file.exportCount,
      fanIn: inDeg
    })

    for (const target of file.resolvedImports) {
      if (target === file.path || !fileByPath.has(target)) {
        continue
      }
      const targetMod = deriveModuleBucket(target)
      if (targetMod === moduleId) {
        continue
      }
      const targetBucket = getOrCreateBucket(targetMod)
      bucket.fanOut += 1
      targetBucket.fanIn += 1
      bucket.upstream.add(targetMod)
      targetBucket.downstream.add(moduleId)
      const edgeKey = `${moduleId}\0${targetMod}`
      moduleEdgeCounts.set(edgeKey, (moduleEdgeCounts.get(edgeKey) ?? 0) + 1)
    }
  }

  const allModuleEdges: ArchitectureReviewGlobalEdge[] = Array.from(moduleEdgeCounts.entries())
    .map(([key, count]) => {
      const [fromModule, toModule] = key.split('\0')
      return { fromModule, toModule, count }
    })
    .sort((a, b) => b.count - a.count || a.fromModule.localeCompare(b.fromModule))

  const allModules: ArchitectureReviewGlobalModule[] = Array.from(moduleBuckets.entries())
    .map(([id, data]) => ({
      id,
      fileCount: data.files.length,
      totalLines: data.totalLines,
      fanIn: data.fanIn,
      fanOut: data.fanOut,
      upstreamModules: Array.from(data.upstream).sort(),
      downstreamModules: Array.from(data.downstream).sort(),
      keyFiles: [...data.files]
        .sort((a, b) => {
          const scoreA = a.fanIn * 3 + a.exportCount + Math.min(a.lines / 100, 10)
          const scoreB = b.fanIn * 3 + b.exportCount + Math.min(b.lines / 100, 10)
          return scoreB - scoreA || a.path.localeCompare(b.path)
        })
        .slice(0, MAX_KEY_FILES_PER_MODULE)
    }))
    .sort((a, b) => {
      const rankA = (a.fanIn + a.fanOut) * 2 + Math.min(a.fileCount, 20)
      const rankB = (b.fanIn + b.fanOut) * 2 + Math.min(b.fileCount, 20)
      return rankB - rankA || a.id.localeCompare(b.id)
    })

  const entrypoints = input.scannedFiles
    .filter((file) => {
      const inDeg = fileFanIn.get(file.path) ?? 0
      const outDeg = fileFanOut.get(file.path) ?? 0
      const base = file.path.split('/').pop() ?? ''
      const stem = base.replace(/\.[^.]+$/, '')
      const depth = file.path.split('/').length
      return (ENTRYPOINT_STEM_RE.test(stem) && depth <= 4) || (inDeg === 0 && outDeg >= 2)
    })
    .sort(
      (a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path)
    )
    .slice(0, MAX_ENTRYPOINTS)
    .map((f) => f.path)

  const hotspotCandidates: { hotspot: ArchitectureReviewGlobalHotspot; score: number }[] = []
  for (const file of input.scannedFiles) {
    const inDeg = fileFanIn.get(file.path) ?? 0
    const outDeg = fileFanOut.get(file.path) ?? 0
    const reason =
      inDeg >= 5 ? 'hub' : outDeg >= 10 ? 'high-coupling' : file.lines >= 400 ? 'large' : null
    if (!reason) {
      continue
    }
    const score = inDeg * 12 + outDeg * 6 + Math.floor(file.lines / 50)
    hotspotCandidates.push({
      score,
      hotspot: {
        path: file.path,
        moduleId: deriveModuleBucket(file.path),
        lines: file.lines,
        fanIn: inDeg,
        fanOut: outDeg,
        reason
      }
    })
  }
  hotspotCandidates.sort(
    (a, b) => b.score - a.score || a.hotspot.path.localeCompare(b.hotspot.path)
  )

  return {
    totalFiles: input.totalFiles,
    scannedCodeFiles: input.scannedFiles.length,
    totalModules: moduleBuckets.size,
    totalLines,
    truncated: input.truncated,
    manifests: input.manifests,
    entrypoints,
    modules: allModules.slice(0, MAX_GLOBAL_MODULES),
    moduleEdges: allModuleEdges.slice(0, MAX_GLOBAL_MODULE_EDGES),
    cycles: detectModuleCycles(allModuleEdges),
    hotspots: hotspotCandidates.slice(0, MAX_HOTSPOTS).map((c) => c.hotspot)
  }
}
