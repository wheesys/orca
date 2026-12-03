import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { collectBranchCompareArchitectureSnapshot } from './architecture-review-branch-snapshot'

const execFileAsync = promisify(execFile)

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd })
  return stdout.trim()
}

describe('collectBranchCompareArchitectureSnapshot with uncommitted local changes', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })))
    tempDirs.length = 0
  })

  it('includes modified and untracked working-tree files without mutating the repo index', async () => {
    const repoDir = await mkdtemp(path.join(os.tmpdir(), 'orca-branch-compare-'))
    tempDirs.push(repoDir)

    await git(repoDir, ['init', '-b', 'main'])
    await git(repoDir, ['config', 'user.email', 'test@example.com'])
    await git(repoDir, ['config', 'user.name', 'Test User'])

    await writeFile(path.join(repoDir, 'base.ts'), 'export const version = 1\n', 'utf8')
    await git(repoDir, ['add', 'base.ts'])
    await git(repoDir, ['commit', '-m', 'init'])
    await git(repoDir, ['branch', 'baseline'])

    await writeFile(path.join(repoDir, 'base.ts'), 'export const version = 2\n', 'utf8')
    await writeFile(
      path.join(repoDir, 'feature.ts'),
      "import { version } from './base'\nexport function readVersion() { return version }\n",
      'utf8'
    )
    const indexBefore = await readFile(path.join(repoDir, '.git', 'index'))

    const snapshot = await collectBranchCompareArchitectureSnapshot({
      worktreePath: repoDir,
      baseRef: 'baseline',
      targetRef: 'main',
      gitOptions: {}
    })

    const indexAfter = await readFile(path.join(repoDir, '.git', 'index'))
    const statusAfter = await git(repoDir, ['status', '--porcelain'])

    expect(indexAfter.equals(indexBefore)).toBe(true)
    expect(statusAfter).toContain('M base.ts')
    expect(statusAfter).toContain('?? feature.ts')
    expect(snapshot.branchComparison?.targetIncludesUncommitted).toBe(true)
    expect(snapshot.branchComparison?.baseIncludesUncommitted).toBeUndefined()
    expect(snapshot.changedFiles.map((f) => [f.path, f.status])).toEqual([
      ['base.ts', 'modified'],
      ['feature.ts', 'added']
    ])
    expect(snapshot.diffPatch).toContain('readVersion')
    expect(snapshot.upstreamEdges).toContainEqual({
      fromFile: 'feature.ts',
      target: './base',
      resolvedPath: 'base.ts',
      kind: 'relative'
    })
    expect(snapshot.downstreamRefs.some((r) => r.referencedByFile === 'feature.ts')).toBe(true)
  })
})
