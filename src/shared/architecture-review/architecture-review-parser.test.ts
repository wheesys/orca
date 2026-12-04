import { describe, expect, it } from 'vitest'
import { formatGlobalScanDigest } from './architecture-review-global-prompt'
import { buildArchitectureImpactMap, buildFocusedFileMap } from './architecture-review-map'
import {
  buildFlowMermaidDiagram,
  buildFlowSequenceDiagram,
  buildFocusedFileMermaidDiagram,
  buildImpactMermaidDiagram
} from './architecture-review-mermaid'
import { parseArchitectureReviewOutput } from './architecture-review-parser'
import {
  buildArchitectureReviewPrompt,
  formatArchitectureFindingsPrompt
} from './architecture-review-prompt'
import { extractImportsAndExports } from './import-export-extractor'
import type { ArchitectureReviewSnapshot } from './architecture-review-types'

describe('parseArchitectureReviewOutput', () => {
  it('parses fenced JSON with think preamble and normalizes file paths', () => {
    const raw = [
      '<think>internal reasoning</think>',
      '```json',
      JSON.stringify({
        summary: 'Introduces an on-demand architecture review flow.',
        conclusion: {
          verdict: 'caution',
          headline: 'Architecture change is modular, with one cancellation risk.',
          recommendation: 'Address the missing cancellation guard before merging.',
          keyDifferences: ['Adds snapshot collector IPC', 'Splits diagram panel']
        },
        flows: [
          {
            title: 'Refresh flow',
            description: 'Collects snapshot then invokes AI review.',
            nodes: [
              { id: 'n1', label: 'Click Refresh', kind: 'entry', file: './src/panel.tsx', line: 42 }
            ],
            edges: []
          }
        ],
        impactNotes: [
          {
            file: 'src/caller.ts',
            direction: 'downstream',
            risk: 'medium',
            reason: 'Calls updated IPC contract'
          },
          {
            file: '/etc/passwd',
            direction: 'upstream',
            risk: 'low',
            reason: 'Absolute path outside repo should be dropped'
          }
        ],
        findings: [
          {
            severity: 'high',
            category: 'architecture',
            title: 'Missing cancellation guard',
            detail: 'Sequential refreshes should cancel stale work.',
            file: 'src/panel.tsx',
            line: 55
          }
        ]
      }),
      '```'
    ].join('\n')

    const parsed = parseArchitectureReviewOutput(raw, new Set(['src/panel.tsx', 'src/caller.ts']))

    expect(parsed.summary).toBe('Introduces an on-demand architecture review flow.')
    expect(parsed.conclusion).toEqual({
      verdict: 'caution',
      headline: 'Architecture change is modular, with one cancellation risk.',
      recommendation: 'Address the missing cancellation guard before merging.',
      keyDifferences: ['Adds snapshot collector IPC', 'Splits diagram panel']
    })
    expect(parsed.flows).toHaveLength(1)
    expect(parsed.flows[0]?.nodes[0]?.file).toBe('src/panel.tsx')
    expect(parsed.impactNotes).toHaveLength(1)
    expect(parsed.impactNotes[0]?.file).toBe('src/caller.ts')
    expect(parsed.findings[0]?.id).toBe('finding-1')
  })

  it('rejects malformed non-JSON output', () => {
    expect(() => parseArchitectureReviewOutput('Not valid JSON output')).toThrow()
  })

  it('drops Git untracked-file findings while keeping real architectural findings', () => {
    const raw = JSON.stringify({
      summary: 'Mixed findings.',
      flows: [],
      impactNotes: [],
      findings: [
        {
          severity: 'medium',
          category: 'architecture',
          title: 'Untracked files in Git working tree',
          detail: 'Run git add to stage untracked file src/new.ts.'
        },
        {
          severity: 'low',
          category: 'architecture',
          title: '存在 Git 未追踪文件',
          detail: '新文件尚未加入 Git 暂存区。'
        },
        {
          severity: 'high',
          category: 'architecture',
          title: 'Untracked promise rejection in worker',
          detail: 'Background worker promise can reject without a catch handler.'
        }
      ]
    })

    const parsed = parseArchitectureReviewOutput(raw)
    expect(parsed.findings).toHaveLength(1)
    expect(parsed.findings[0]?.title).toBe('Untracked promise rejection in worker')
    expect(parsed.findings[0]?.id).toBe('finding-1')
  })
})

const SAMPLE_SNAPSHOT: ArchitectureReviewSnapshot = {
  worktreePath: '/tmp/repo',
  branch: 'feat/test',
  baseRef: 'main',
  fingerprint: 'abc123',
  collectedAt: '2026-12-03T00:00:00.000Z',
  changedFiles: [
    {
      path: 'src/main/service/handler.ts',
      status: 'modified',
      area: 'unstaged',
      additions: 10,
      deletions: 2
    }
  ],
  upstreamEdges: [
    {
      fromFile: 'src/main/service/handler.ts',
      target: '../../shared/contracts/api',
      resolvedPath: 'src/shared/contracts/api.ts',
      kind: 'relative'
    },
    { fromFile: 'src/main/service/handler.ts', target: 'react', kind: 'package' }
  ],
  downstreamRefs: [
    {
      targetFile: 'src/main/service/handler.ts',
      referencedByFile: 'src/renderer/src/components/panel/View.tsx',
      line: 5,
      matchedText: "import { x } from './handler'",
      symbolOrPath: 'handler'
    }
  ],
  truncatedDiff: false,
  diffBudgetChars: 24000,
  diffPatch: ''
}

describe('Mermaid builders', () => {
  it('sanitizes special characters and drops dangling edges in flow diagrams', () => {
    const diagram = buildFlowMermaidDiagram({
      id: 'flow-1',
      title: 'Edge Test',
      description: '',
      nodes: [
        {
          id: 'a',
          label: 'Call foo(bar) [new]; "quoted"',
          kind: 'entry',
          file: 'src/a.ts',
          line: 10
        },
        { id: 'b', label: 'Persist <state>', kind: 'side-effect' }
      ],
      edges: [
        { from: 'a', to: 'b', label: 'writes [json]' },
        { from: 'a', to: 'missing', label: 'dangling' }
      ]
    })

    expect(diagram).not.toBeNull()
    expect(diagram).toContain('flowchart TD')
    expect(diagram).toContain('n0["Call foo bar new quoted - src/a.ts:10"]')
    expect(diagram).toContain('n0 -->|"writes json"| n1')
    expect(diagram).not.toContain('missing')
  })

  it('builds vertical layered module impact diagram and single-file focus star diagram', () => {
    const diagram = buildImpactMermaidDiagram(SAMPLE_SNAPSHOT)
    expect(diagram).toContain('flowchart TD')
    expect(diagram).toContain('subgraph Upstream')
    expect(diagram).toContain('subgraph Changed')
    expect(diagram).toContain('subgraph Downstream')
    expect(diagram).toContain('shared/contracts')
    expect(diagram).toContain('main/service · 1 files')
    expect(diagram).toContain('renderer/panel · 1 refs')
    expect(diagram).not.toContain('react')
    expect(diagram).toContain('u0 --> c0')
    expect(diagram).toContain('c0 --> d0')

    const zhDiagram = buildImpactMermaidDiagram(SAMPLE_SNAPSHOT, {
      upstream: '上游模块',
      changed: '变更模块',
      downstream: '下游受影响模块',
      filesCount: (count) => `${count} 个文件`,
      refsCount: (count) => `${count} 处引用`
    })
    expect(zhDiagram).toContain('subgraph Upstream["上游模块"]')
    expect(zhDiagram).toContain('subgraph Changed["变更模块"]')
    expect(zhDiagram).toContain('subgraph Downstream["下游受影响模块"]')
    expect(zhDiagram).toContain('main/service · 1 个文件')

    const focusDiagram = buildFocusedFileMermaidDiagram(
      SAMPLE_SNAPSHOT,
      'src/main/service/handler.ts',
      { statusTags: { modified: '改' } }
    )
    expect(focusDiagram).toContain('flowchart TD')
    expect(focusDiagram).toContain('center["改: …/service/handler.ts"]')
    expect(focusDiagram).toContain('u0 --> center')
    expect(focusDiagram).toContain('center --> d0')
  })

  it('builds sanitized sequence diagram for multi-step flows', () => {
    const seq = buildFlowSequenceDiagram({
      id: 'flow-seq',
      title: 'Refresh sequence',
      description: '',
      nodes: [
        {
          id: 'ui',
          label: 'Click: Refresh',
          kind: 'entry',
          file: 'src/renderer/src/components/panel/Panel.tsx',
          line: 10
        },
        {
          id: 'ipc',
          label: 'Collect snapshot',
          kind: 'new',
          file: 'src/main/ipc/handler.ts',
          line: 20
        }
      ],
      edges: [{ from: 'ui', to: 'ipc', label: 'git:collect' }]
    })

    expect(seq).toContain('sequenceDiagram')
    expect(seq).toContain('participant p0 as renderer/panel')
    expect(seq).toContain('participant p1 as main/ipc')
    expect(seq).toContain('p0->>p1: git - collect')
  })

  it('instructs AI output in Orca UI language while preserving code identifiers', () => {
    const prompt = buildArchitectureReviewPrompt(
      { ...SAMPLE_SNAPSHOT, changedFiles: [] },
      undefined,
      'zh'
    )
    expect(prompt).toContain('Simplified Chinese (简体中文)')
    expect(prompt).toContain('Keep ALL code identifiers and Git branch/ref names verbatim')
  })

  it('frames branch-comparison prompts with divergence and commit history', () => {
    const prompt = buildArchitectureReviewPrompt(
      {
        ...SAMPLE_SNAPSHOT,
        targetRef: 'feat/new-arch',
        branchComparison: {
          baseRef: 'main',
          targetRef: 'feat/new-arch',
          baseOid: '1111111',
          headOid: '2222222',
          mergeBase: '0000000',
          aheadCount: 3,
          behindCount: 1,
          targetOnlyCommits: ['abc1234 feat: add branch compare'],
          baseOnlyCommits: ['def5678 fix: base hotfix']
        }
      },
      undefined,
      'zh'
    )
    expect(prompt).toContain('between base branch `main` and target branch `feat/new-arch`')
    expect(prompt).toContain('+3 ahead / -1 behind')
    expect(prompt).toContain('abc1234 feat: add branch compare')
    expect(prompt).toContain('def5678 fix: base hotfix')
    expect(prompt).toContain('"conclusion": {')
  })

  it('frames global-scan prompts with module, cycle, hotspot, and digest sections without duplication', () => {
    const globalScan = {
      totalFiles: 120,
      scannedCodeFiles: 80,
      totalModules: 6,
      totalLines: 5400,
      truncated: false,
      manifests: ['package.json'],
      entrypoints: ['src/main/index.ts'],
      modules: [
        {
          id: 'main/ipc',
          fileCount: 12,
          totalLines: 900,
          fanIn: 8,
          fanOut: 14,
          upstreamModules: ['shared/contracts'],
          downstreamModules: ['renderer/panel'],
          keyFiles: [{ path: 'src/main/ipc/router.ts', lines: 120, exportCount: 4, fanIn: 8 }]
        }
      ],
      moduleEdges: [{ fromModule: 'main/ipc', toModule: 'shared/contracts', count: 5 }],
      cycles: [['main/ipc', 'shared/contracts', 'main/ipc']],
      hotspots: [
        {
          path: 'src/main/ipc/router.ts',
          moduleId: 'main/ipc',
          lines: 120,
          fanIn: 8,
          fanOut: 14,
          reason: 'high-coupling' as const
        }
      ]
    }
    const prompt = buildArchitectureReviewPrompt(
      {
        ...SAMPLE_SNAPSHOT,
        scope: 'global',
        changedFiles: [],
        globalScan,
        diffPatch: formatGlobalScanDigest(globalScan, [])
      },
      undefined,
      'zh'
    )
    expect(prompt).toContain('Scan mode: global-scan')
    expect(prompt).toContain('main/ipc -> shared/contracts -> main/ipc')
    expect(prompt).toContain('[high-coupling] src/main/ipc/router.ts')
    expect(prompt).toContain('Stats: totalFiles=120')
    expect(prompt).not.toContain('Top modules:')
    expect(prompt).not.toContain('Top hotspots:')
  })
})

describe('extractImportsAndExports', () => {
  it('extracts TS imports and meaningful exported symbols while dropping noisy names', () => {
    const code = [
      "import { foo } from './foo-helper'",
      "import type { Bar } from '@/types/bar'",
      "const mod = require('pkg-a')",
      'export async function computeImpactGraph() {}',
      'export class ArchitectureScanner {}',
      'export const run = () => {}',
      'export { alpha as BetaService, default }'
    ].join('\n')

    const extracted = extractImportsAndExports('src/scanner.ts', code)
    expect(extracted.imports).toEqual(['./foo-helper', '@/types/bar', 'pkg-a'])
    expect(extracted.exportedSymbols).toEqual([
      'computeImpactGraph',
      'ArchitectureScanner',
      'BetaService'
    ])
  })
})

describe('Interactive Architecture Map builders', () => {
  it('separates upstream, changed, and downstream tiers with module links and file focus', () => {
    const impactMap = buildArchitectureImpactMap(SAMPLE_SNAPSHOT)
    expect(impactMap?.upstreamModules.map((m) => m.id)).toEqual(['shared/contracts'])
    expect(impactMap?.changedModules[0]?.id).toBe('main/service')
    expect(impactMap?.changedModules[0]?.upstreamModules).toEqual(['shared/contracts'])
    expect(impactMap?.changedModules[0]?.downstreamModules).toEqual(['renderer/panel'])
    expect(impactMap?.downstreamModules[0]).toMatchObject({
      id: 'renderer/panel',
      refCount: 1,
      topRef: { file: 'src/renderer/src/components/panel/View.tsx', line: 5 }
    })

    const focusMap = buildFocusedFileMap(SAMPLE_SNAPSHOT, 'src/main/service/handler.ts')
    expect(focusMap?.upstream).toEqual([
      { label: 'src/shared/contracts/api.ts', resolvedPath: 'src/shared/contracts/api.ts' }
    ])
    expect(focusMap?.downstream[0]?.file).toBe('src/renderer/src/components/panel/View.tsx')

    const packageOnlyMap = buildFocusedFileMap(
      {
        ...SAMPLE_SNAPSHOT,
        upstreamEdges: [
          { fromFile: 'src/main/service/handler.ts', target: 'react', kind: 'package' }
        ]
      },
      'src/main/service/handler.ts'
    )
    expect(packageOnlyMap?.upstream).toEqual([])
  })

  it('filters external packages and untracked noise in prompts and requires investigation first', () => {
    const reviewPrompt = buildArchitectureReviewPrompt({
      ...SAMPLE_SNAPSHOT,
      changedFiles: [
        {
          path: 'src/new.ts',
          status: 'added',
          area: 'untracked',
          additions: 5,
          deletions: 0
        }
      ]
    })
    expect(reviewPrompt).toContain('shared/contracts/api.ts')
    expect(reviewPrompt).not.toContain('-> react (package)')
    expect(reviewPrompt).not.toContain('area=untracked')
    expect(reviewPrompt).toContain('Do NOT report findings about Git working-tree')

    const sendPrompt = formatArchitectureFindingsPrompt([
      {
        id: 'f1',
        severity: 'high',
        category: 'architecture',
        title: 'Race condition',
        detail: 'Concurrent refresh skips lock.'
      }
    ])
    expect(sendPrompt).toContain('investigate the following architecture review findings first')
    expect(sendPrompt).toContain('Do NOT modify any code directly')
  })
})
