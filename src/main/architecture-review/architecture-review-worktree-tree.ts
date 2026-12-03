import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { gitOptionalLocksDisabledEnv } from '../git/command-runner/git-environment/git-process-env'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import { runGitSafe } from './architecture-review-git-diff'
import type { LocalGitOptions } from './architecture-review-git-ref-scan'

export async function listLocalWorktreesByBranchRef(
  worktreePath: string,
  gitOptions: LocalGitOptions,
  signal?: AbortSignal
): Promise<Map<string, string>> {
  const raw = await runGitSafe(
    worktreePath,
    gitOptions,
    ['worktree', 'list', '--porcelain'],
    signal
  )
  const map = new Map<string, string>()
  if (!raw) {
    return map
  }
  let currentPath: string | null = null
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      currentPath = null
      continue
    }
    if (line.startsWith('worktree ')) {
      currentPath = line.slice('worktree '.length).trim()
    } else if (line.startsWith('branch ') && currentPath) {
      const branchRef = line.slice('branch '.length).trim()
      if (branchRef.startsWith('refs/heads/') && !map.has(branchRef)) {
        map.set(branchRef, currentPath)
      }
    }
  }
  return map
}

export async function resolveBranchComparisonTreeOid(input: {
  worktreePath: string
  ref: string
  commitOid: string
  worktreesByBranch: ReadonlyMap<string, string>
  gitOptions: LocalGitOptions
  signal?: AbortSignal
}): Promise<{ treeOid: string; includesUncommitted: boolean }> {
  const { worktreePath, ref, commitOid, worktreesByBranch, gitOptions, signal } = input
  if (gitOptions.wslDistro) {
    return { treeOid: commitOid, includesUncommitted: false }
  }
  const fullRef = (
    await runGitSafe(worktreePath, gitOptions, ['rev-parse', '--symbolic-full-name', ref], signal)
  )?.trim()
  if (!fullRef || !fullRef.startsWith('refs/heads/')) {
    return { treeOid: commitOid, includesUncommitted: false }
  }
  const checkedOutPath = worktreesByBranch.get(fullRef)
  if (!checkedOutPath) {
    return { treeOid: commitOid, includesUncommitted: false }
  }

  const statusRaw = await runGitSafe(
    checkedOutPath,
    {
      ...gitOptions,
      env: gitOptionalLocksDisabledEnv(gitOptions.env)
    },
    ['status', '--porcelain=v1', '-z', '-uall'],
    signal
  )
  if (!statusRaw || statusRaw.length === 0) {
    return { treeOid: commitOid, includesUncommitted: false }
  }

  const tmpIndexPath = path.join(os.tmpdir(), `orca-arch-idx-${randomUUID()}`)
  const env: NodeJS.ProcessEnv = {
    ...gitOptionalLocksDisabledEnv(gitOptions.env),
    GIT_INDEX_FILE: tmpIndexPath
  }
  const execOpts = { cwd: checkedOutPath, ...gitOptions, env, signal }

  try {
    await gitExecFileAsync(['read-tree', 'HEAD'], execOpts)
    await gitExecFileAsync(['add', '-A'], execOpts)
    const [{ stdout }, headTreeRaw] = await Promise.all([
      gitExecFileAsync(['write-tree'], execOpts),
      runGitSafe(checkedOutPath, gitOptions, ['rev-parse', `${commitOid}^{tree}`], signal)
    ])
    const treeOid = stdout.trim()
    const headTreeOid = headTreeRaw?.trim()
    if (!treeOid || (headTreeOid && treeOid === headTreeOid)) {
      return { treeOid: commitOid, includesUncommitted: false }
    }
    return { treeOid, includesUncommitted: true }
  } catch {
    return { treeOid: commitOid, includesUncommitted: false }
  } finally {
    await rm(tmpIndexPath, { force: true }).catch(() => {})
  }
}
