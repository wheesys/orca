import { describe, expect, it } from 'vitest'
import {
  buildGlobalArchitectureScan,
  detectModuleCycles,
  sampleFilesEvenlyByModule
} from './architecture-review-global-graph'

describe('sampleFilesEvenlyByModule', () => {
  it('balances samples round-robin across modules when repository exceeds limit', () => {
    const files = [
      'src/a/one.ts',
      'src/a/two.ts',
      'src/a/three.ts',
      'src/a/four.ts',
      'src/b/one.ts',
      'src/c/one.ts'
    ]
    const { selected, truncated } = sampleFilesEvenlyByModule(files, 4)
    expect(truncated).toBe(true)
    expect(selected).toHaveLength(4)
    expect(selected.some((p) => p.startsWith('src/b/'))).toBe(true)
    expect(selected.some((p) => p.startsWith('src/c/'))).toBe(true)
  })
})

describe('detectModuleCycles', () => {
  it('detects unique circular dependencies and returns empty for DAGs', () => {
    expect(
      detectModuleCycles([
        { fromModule: 'a', toModule: 'b', count: 1 },
        { fromModule: 'b', toModule: 'c', count: 1 }
      ])
    ).toEqual([])

    const cycles = detectModuleCycles([
      { fromModule: 'mod-b', toModule: 'mod-a', count: 2 },
      { fromModule: 'mod-a', toModule: 'mod-b', count: 1 },
      { fromModule: 'mod-c', toModule: 'mod-a', count: 1 },
      { fromModule: 'mod-b', toModule: 'mod-c', count: 1 }
    ])
    expect(cycles).toEqual([
      ['mod-a', 'mod-b', 'mod-a'],
      ['mod-a', 'mod-b', 'mod-c', 'mod-a']
    ])
  })
})

describe('buildGlobalArchitectureScan', () => {
  it('computes module coupling, hotspots, entrypoints, and cycles accurately', () => {
    const hub = 'src/shared/core.ts'
    const scan = buildGlobalArchitectureScan({
      totalFiles: 12,
      truncated: false,
      manifests: ['package.json'],
      scannedFiles: [
        {
          path: 'src/main/index.ts',
          lines: 80,
          exportCount: 1,
          resolvedImports: [hub, 'src/main/worker.ts']
        },
        {
          path: 'src/main/worker.ts',
          lines: 420,
          exportCount: 2,
          resolvedImports: [hub, 'src/renderer/view.ts']
        },
        {
          path: 'src/renderer/view.ts',
          lines: 120,
          exportCount: 3,
          resolvedImports: [hub, 'src/main/worker.ts']
        },
        { path: 'src/cli/cmd1.ts', lines: 50, exportCount: 1, resolvedImports: [hub] },
        { path: 'src/cli/cmd2.ts', lines: 50, exportCount: 1, resolvedImports: [hub] },
        { path: 'src/cli/cmd3.ts', lines: 50, exportCount: 1, resolvedImports: [hub] },
        { path: hub, lines: 90, exportCount: 8, resolvedImports: [] }
      ]
    })

    expect(scan.totalModules).toBe(4)
    expect(scan.entrypoints).toContain('src/main/index.ts')
    expect(scan.cycles).toEqual([['main', 'renderer', 'main']])
    expect(scan.hotspots.find((h) => h.path === hub)?.reason).toBe('hub')
    expect(scan.hotspots.find((h) => h.path === 'src/main/worker.ts')?.reason).toBe('large')
    const sharedMod = scan.modules.find((m) => m.id === 'shared')
    expect(sharedMod?.fanIn).toBe(6)
    expect(sharedMod?.downstreamModules).toEqual(['cli', 'main', 'renderer'])
  })
})
