import { describe, expect, it } from 'vitest'
import { isSafeBranchRefInput } from './architecture-review-git-diff'

describe('isSafeBranchRefInput', () => {
  it('accepts valid local, remote-tracking, and full refs', () => {
    expect(isSafeBranchRefInput('main')).toBe(true)
    expect(isSafeBranchRefInput('origin/main')).toBe(true)
    expect(isSafeBranchRefInput('feat/architecture-review')).toBe(true)
    expect(isSafeBranchRefInput('refs/heads/main')).toBe(true)
    expect(isSafeBranchRefInput('refs/remotes/origin/main')).toBe(true)
    expect(isSafeBranchRefInput('release-v1.2.3')).toBe(true)
  })

  it('rejects empty, option-injection, traversal, and malformed git refs', () => {
    expect(isSafeBranchRefInput('')).toBe(false)
    expect(isSafeBranchRefInput('--exec=rm')).toBe(false)
    expect(isSafeBranchRefInput('-main')).toBe(false)
    expect(isSafeBranchRefInput('main..dev')).toBe(false)
    expect(isSafeBranchRefInput('main@{1}')).toBe(false)
    expect(isSafeBranchRefInput('/main')).toBe(false)
    expect(isSafeBranchRefInput('main/')).toBe(false)
    expect(isSafeBranchRefInput('main.')).toBe(false)
    expect(isSafeBranchRefInput('refs/.hidden')).toBe(false)
    expect(isSafeBranchRefInput('main.lock')).toBe(false)
    expect(isSafeBranchRefInput('main branch')).toBe(false)
    expect(isSafeBranchRefInput('main~1')).toBe(false)
  })
})
