import { describe, expect, it } from 'vitest'
import { planCommitMessageGeneration } from './commit-message-plan'

describe('planCommitMessageGeneration', () => {
  it('pipes the Cursor prompt on stdin so Windows batch launchers can start it (#8793)', () => {
    const prompt = 'Write a commit message.\n\ndiff --git a/x b/x'
    const result = planCommitMessageGeneration({ agentId: 'cursor', model: 'auto' }, prompt)

    expect(result).toMatchObject({
      ok: true,
      plan: {
        binary: 'cursor-agent',
        args: ['--print', '--mode', 'ask', '--trust', '--output-format', 'text', '--model', 'auto'],
        stdinPayload: prompt
      }
    })
  })

  it('isolates Claude system prompt and setting sources when isolatedSystemPrompt is set', () => {
    const result = planCommitMessageGeneration(
      {
        agentId: 'claude',
        model: 'sonnet',
        toolFree: true,
        isolatedSystemPrompt: 'Return ONLY JSON.'
      },
      'Review changes'
    )

    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.plan.args).toContain('--system-prompt')
    expect(result.plan.args).toContain('Return ONLY JSON.')
    expect(result.plan.args).toContain('--setting-sources')
    expect(result.plan.args).toContain('user')
    expect(result.plan.args).toContain('--tools')
    expect(result.plan.args).toContain('')
  })
})
