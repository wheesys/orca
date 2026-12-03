import { parseArchitectureReviewOutput } from '../../shared/architecture-review/architecture-review-parser'
import { buildArchitectureReviewPrompt } from '../../shared/architecture-review/architecture-review-prompt'
import type {
  ArchitectureReviewReport,
  ArchitectureReviewSnapshot,
  GenerateArchitectureReviewResult
} from '../../shared/architecture-review/architecture-review-types'
import { isCustomAgentId } from '../../shared/source-control/ai/generation/commit-message-agent-spec'
import {
  cleanGeneratedCommitMessage,
  stripPrefilledReasoningPreamble
} from '../../shared/source-control/ai/generation/commit-message-agent-output'
import { planCommitMessageGeneration } from '../../shared/source-control/ai/generation/commit-message-plan'
import { STAGED_DIFF_BYTE_BUDGET } from '../../shared/source-control/ai/generation/commit-message-prompt'
import type { ResolvedSourceControlAiGenerationParams } from '../../shared/source-control/ai/source-control-ai-operation-resolution'
import { textGenerationFailureCodeFields } from '../../shared/text-generation/text-generation-failure-copy'
import {
  commandBackslashMode,
  runGenerationRequest
} from '../text-generation/agent-generation-request'
import { spawnSourceControlAgent } from '../text-generation/execution/source-control-agent-launch'
import { fitsLocalCommandLine } from '../text-generation/execution/source-control-command-line-budget'
import { ARCHITECTURE_REVIEW_GENERATION_TIMEOUT_MS } from '../text-generation/execution/source-control-generation-limits'
import { cancelLocalGeneration } from '../text-generation/execution/source-control-generation-lanes'
import type { CommitMessageGenerationTarget } from '../text-generation/source-control-text-generation-types'

const COMMAND_LINE_FIT_HEADROOM = 1_000

function fitArchitecturePromptToCommandLine(
  params: ResolvedSourceControlAiGenerationParams,
  target: CommitMessageGenerationTarget,
  snapshot: ArchitectureReviewSnapshot,
  language?: string
): string {
  const fullPrompt = buildArchitectureReviewPrompt(snapshot, undefined, language)
  if (
    target.kind !== 'local' ||
    target.wslDistro ||
    (process.platform !== 'win32' && process.platform !== 'linux')
  ) {
    return fullPrompt
  }
  const fits = (candidate: string): boolean => {
    const planned = planCommitMessageGeneration(
      { ...params, backslash: commandBackslashMode(target), toolFree: true },
      candidate
    )
    return !planned.ok || fitsLocalCommandLine(planned.plan, COMMAND_LINE_FIT_HEADROOM)
  }
  if (fits(fullPrompt)) {
    return fullPrompt
  }
  const minimum = buildArchitectureReviewPrompt(snapshot, 0, language)
  if (!fits(minimum)) {
    return minimum
  }
  let best = minimum
  let low = 1
  let high = Math.min(snapshot.diffPatch.length, STAGED_DIFF_BYTE_BUDGET)
  while (low <= high) {
    const budget = Math.floor((low + high) / 2)
    const candidate = buildArchitectureReviewPrompt(snapshot, budget, language)
    if (fits(candidate)) {
      best = candidate
      low = budget + 1
    } else {
      high = budget - 1
    }
  }
  return best
}

function collectKnownFiles(snapshot: ArchitectureReviewSnapshot): Set<string> {
  const files = new Set<string>()
  for (const file of snapshot.changedFiles) {
    files.add(file.path)
  }
  for (const edge of snapshot.upstreamEdges) {
    files.add(edge.fromFile)
    if (edge.resolvedPath) {
      files.add(edge.resolvedPath)
    }
  }
  for (const ref of snapshot.downstreamRefs) {
    files.add(ref.targetFile)
    files.add(ref.referencedByFile)
  }
  return files
}

function parseReportWithRetry(
  raw: string,
  agentId: ResolvedSourceControlAiGenerationParams['agentId'],
  knownFiles: ReadonlySet<string>
): ArchitectureReviewReport {
  try {
    return parseArchitectureReviewOutput(raw, knownFiles)
  } catch (error) {
    const answer = isCustomAgentId(agentId) ? stripPrefilledReasoningPreamble(raw) : raw
    if (answer === raw) {
      throw error
    }
    return parseArchitectureReviewOutput(cleanGeneratedCommitMessage(answer), knownFiles)
  }
}

export function cancelGenerateArchitectureReviewLocal(cwd: string): void {
  cancelLocalGeneration('architecture-review', cwd)
}

export async function generateArchitectureReviewFromSnapshot(
  snapshot: ArchitectureReviewSnapshot,
  params: ResolvedSourceControlAiGenerationParams,
  target: CommitMessageGenerationTarget,
  language?: string
): Promise<GenerateArchitectureReviewResult> {
  const prompt = fitArchitecturePromptToCommandLine(params, target, snapshot, language)
  const result = await runGenerationRequest({
    params,
    prompt,
    target,
    operation: 'architecture-review',
    spawnAgent: spawnSourceControlAgent,
    timeoutMs: ARCHITECTURE_REVIEW_GENERATION_TIMEOUT_MS
  })
  if (!result.success) {
    return {
      success: false,
      error: result.error,
      canceled: result.canceled,
      ...textGenerationFailureCodeFields(result)
    }
  }
  try {
    const knownFiles = collectKnownFiles(snapshot)
    const report = parseReportWithRetry(result.rawOutput, params.agentId, knownFiles)
    return {
      success: true,
      report,
      agentLabel: result.agentLabel
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Invalid JSON format.'
    return {
      success: false,
      error: `Failed to parse architecture review output: ${detail}`,
      reviewErrorCode: 'parse_failed',
      reviewErrorDetail: detail
    }
  }
}
