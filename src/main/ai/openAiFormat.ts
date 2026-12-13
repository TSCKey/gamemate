// OpenAI's Chat Completions format, which GameMate's built-in engine (llama.cpp), OpenAI and
// OpenRouter all speak: GameMate's conversation written in it, and the tool calls read from it.
import type { LlmMessage, LlmTool, LlmToolCall } from './llm'

type ContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export interface OpenAiToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | ContentPart[] | null
  tool_calls?: OpenAiToolCall[]
  tool_call_id?: string
  reasoning_content?: string
  reasoning_details?: unknown[]
}

export function toOpenAiMessages(messages: LlmMessage[]): OpenAiMessage[] {
  // Chat templates such as Qwen's only accept one system message, at the start. The opening
  // instructions go there; context added later (like a looked-up recipe) is attached to the
  // question that follows it, so it stays right next to it.
  const firstOther = messages.findIndex((m) => m.role !== 'system')
  const leading = firstOther === -1 ? messages : messages.slice(0, firstOther)
  const system = leading.map((m) => m.content)
  const out: OpenAiMessage[] = []
  let context: string[] = []
  messages.slice(leading.length).forEach((m, i) => {
    if (m.role === 'system') {
      context.push(m.content)
    } else if (m.role === 'user' && context.length) {
      out.push(convert({ ...m, content: `${context.join('\n\n')}\n\n${m.content}` }, i))
      context = []
    } else {
      out.push(convert(m, i))
    }
  })
  system.push(...context)
  return system.length ? [{ role: 'system', content: system.join('\n\n') }, ...out] : out
}

function convert(m: LlmMessage, i: number): OpenAiMessage {
  switch (m.role) {
    case 'system':
      return { role: 'system', content: m.content }
    case 'user':
      return m.images?.length
        ? {
            role: 'user',
            content: [
              ...m.images.map((data): ContentPart => ({
                type: 'image_url',
                image_url: { url: `data:image/jpeg;base64,${data}` }
              })),
              { type: 'text', text: m.content }
            ]
          }
        : { role: 'user', content: m.content }
    case 'assistant': {
      // The model's own thinking from this turn, sent back so it can continue after a tool call:
      // llama.cpp's as text, OpenRouter's as it came.
      const raw = m.raw as { reasoning_content?: unknown; reasoning_details?: unknown } | undefined
      const reasoning = raw?.reasoning_content
      return {
        role: 'assistant',
        content: m.content || null,
        ...(typeof reasoning === 'string' && reasoning ? { reasoning_content: reasoning } : {}),
        ...(Array.isArray(raw?.reasoning_details)
          ? { reasoning_details: raw.reasoning_details }
          : {}),
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((c, j) => ({
                id: c.id ?? `call_${i}_${j}`,
                type: 'function' as const,
                function: { name: c.name, arguments: JSON.stringify(c.arguments) }
              }))
            }
          : {})
      }
    }
    case 'tool':
      return { role: 'tool', content: m.content, tool_call_id: m.callId ?? '' }
  }
}

export function parseArguments(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text || '{}')
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export const toOpenAiTools = (tools: LlmTool[]): object[] =>
  tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters }
  }))

// A piece of a tool call in a streamed answer.
export interface ToolCallDelta {
  index: number
  id?: string
  function?: { name?: string; arguments?: string }
}

// Puts streamed tool calls together: the name comes first, then its arguments bit by bit.
export class ToolCallCollector {
  private readonly calls: { id?: string; name: string; args: string }[] = []

  add(deltas: ToolCallDelta[] | undefined): void {
    for (const call of deltas ?? []) {
      const slot = (this.calls[call.index] ??= { name: '', args: '' })
      if (call.id) slot.id = call.id
      if (call.function?.name) slot.name += call.function.name
      if (call.function?.arguments) slot.args += call.function.arguments
    }
  }

  done(): LlmToolCall[] {
    return this.calls
      .filter(Boolean)
      .map((c) => ({ id: c.id, name: c.name, arguments: parseArguments(c.args) }))
  }
}
