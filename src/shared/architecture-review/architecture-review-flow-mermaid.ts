import type {
  ArchitectureReviewFlow,
  ArchitectureReviewFlowEdge,
  ArchitectureReviewFlowNode,
  ArchitectureReviewFlowNodeKind
} from './architecture-review-types'
import {
  deriveModuleBucket,
  sanitizeMermaidLabel,
  sanitizeSequenceMessage,
  shortPathLabel
} from './architecture-review-mermaid'

const MAX_SEQUENCE_PARTICIPANTS = 8

const FLOW_CLASS_NAMES: Record<ArchitectureReviewFlowNodeKind, string> = {
  entry: 'entryNode',
  new: 'newNode',
  modified: 'modifiedNode',
  downstream: 'downstreamNode',
  'side-effect': 'sideEffectNode'
}

export function buildFlowMermaidDiagram(flow: ArchitectureReviewFlow): string | null {
  if (flow.nodes.length === 0) {
    return null
  }

  const lines: string[] = ['flowchart TD']
  const safeIdByRaw = new Map<string, string>()

  flow.nodes.forEach((node, index) => {
    const safeId = `n${index}`
    safeIdByRaw.set(node.id, safeId)
    const location = node.file
      ? `${shortPathLabel(node.file)}${node.line ? `:${node.line}` : ''}`
      : ''
    const labelText = location ? `${node.label} - ${location}` : node.label
    lines.push(`  ${safeId}["${sanitizeMermaidLabel(labelText)}"]`)
  })

  for (const edge of flow.edges) {
    const fromId = safeIdByRaw.get(edge.from)
    const toId = safeIdByRaw.get(edge.to)
    if (!fromId || !toId) {
      continue
    }
    if (edge.label && edge.label.trim().length > 0) {
      lines.push(`  ${fromId} -->|"${sanitizeMermaidLabel(edge.label)}"| ${toId}`)
    } else {
      lines.push(`  ${fromId} --> ${toId}`)
    }
  }

  lines.push('  classDef entryNode stroke-dasharray: 4 2')
  lines.push('  classDef newNode stroke-width:2.5px')
  lines.push('  classDef modifiedNode stroke-width:2px')
  lines.push('  classDef downstreamNode stroke-width:1px')
  lines.push('  classDef sideEffectNode stroke-dasharray: 2 2')

  flow.nodes.forEach((node) => {
    const safeId = safeIdByRaw.get(node.id)
    if (safeId) {
      lines.push(`  class ${safeId} ${FLOW_CLASS_NAMES[node.kind]}`)
    }
  })

  return lines.join('\n')
}

function participantKeyForNode(node: ArchitectureReviewFlowNode): string {
  if (node.file) {
    return deriveModuleBucket(node.file)
  }
  return node.label
}

export function buildFlowSequenceDiagram(flow: ArchitectureReviewFlow): string | null {
  if (flow.nodes.length < 2) {
    return null
  }

  const nodeById = new Map<string, ArchitectureReviewFlowNode>()
  for (const node of flow.nodes) {
    nodeById.set(node.id, node)
  }

  const participantIdByKey = new Map<string, string>()
  const participants: { id: string; label: string }[] = []
  for (const node of flow.nodes) {
    const key = participantKeyForNode(node)
    if (!participantIdByKey.has(key)) {
      if (participants.length >= MAX_SEQUENCE_PARTICIPANTS) {
        continue
      }
      const id = `p${participants.length}`
      participantIdByKey.set(key, id)
      participants.push({ id, label: sanitizeSequenceMessage(key) })
    }
  }

  const effectiveEdges: readonly ArchitectureReviewFlowEdge[] =
    flow.edges.length > 0
      ? flow.edges
      : flow.nodes.slice(0, -1).map((node, index) => ({
          from: node.id,
          to: flow.nodes[index + 1].id
        }))

  const messageLines: string[] = []
  for (const edge of effectiveEdges) {
    const fromNode = nodeById.get(edge.from)
    const toNode = nodeById.get(edge.to)
    if (!fromNode || !toNode) {
      continue
    }
    const fromParticipant = participantIdByKey.get(participantKeyForNode(fromNode))
    const toParticipant = participantIdByKey.get(participantKeyForNode(toNode))
    if (!fromParticipant || !toParticipant) {
      continue
    }
    const messageText = edge.label?.trim() || toNode.label
    messageLines.push(
      `  ${fromParticipant}->>${toParticipant}: ${sanitizeSequenceMessage(messageText)}`
    )
  }

  if (messageLines.length === 0) {
    return null
  }

  const lines: string[] = ['sequenceDiagram']
  for (const participant of participants) {
    lines.push(`  participant ${participant.id} as ${participant.label}`)
  }
  lines.push(...messageLines)
  return lines.join('\n')
}
