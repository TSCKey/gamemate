// Talks to the built-in engine (llama.cpp's llama-server) through its OpenAI-compatible
// chat API. Kept free of Electron so it can be tested against a running server directly.
import type { LlmMessage, LlmOptions, LlmReply, LlmToolCall } from './llm'
import { forEachLine } from './lines'
import { t } from '../system/i18n'
import { UnreachableError } from './errors'
import { requestSignal, throwIfStopped } from './stop'
import {
  parseArguments,
  ToolCallCollector,
  toOpenAiMessages,
  toOpenAiTools,
  type OpenAiToolCall,
  type ToolCallDelta
} from './openAiFormat'
export { toOpenAiMessages }

const TIMEOUT_MS = 180_000
// Room for thinking plus the answer; quick background checks get much less.
const MAX_TOKENS = 4096
const MAX_TOKENS_FAST = 512
// Free-text fields in structured replies, so a small model can't ramble until the context fills.
const MAX_STRING_LENGTH = 400
// Qwen's recommended sampling for thinking and non-thinking replies (every catalog model is Qwen).
const SAMPLING = { temperature: 0.6, top_p: 0.95, top_k: 20, min_p: 0 }
const SAMPLING_FAST = { temperature: 0.7, top_p: 0.8, top_k: 20, min_p: 0 }

export interface EngineServer {
  url: string
  apiKey: string
}

interface CompletionResponse {
  choices?: {
    message?: {
      content?: string | null
      reasoning_content?: string | null
      tool_calls?: OpenAiToolCall[]
    }
  }[]
  error?: { message?: string }
}

// Adds a maximum length to every free-text string in a JSON schema.
function boundStrings(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(boundStrings)
  if (typeof schema !== 'object' || schema === null) return schema
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(schema)) out[key] = boundStrings(value)
  if (out.type === 'string' && !('enum' in out) && !('maxLength' in out)) {
    out.maxLength = MAX_STRING_LENGTH
  }
  return out
}

interface StreamChunk {
  choices?: {
    delta?: {
      content?: string | null
      reasoning_content?: string | null
      tool_calls?: ToolCallDelta[]
    }
  }[]
  error?: { message?: string }
}

// Reads a streamed answer (server-sent events), passing the visible text on as it arrives.
async function readStream(
  body: ReadableStream<Uint8Array>,
  onText: (delta: string) => void
): Promise<LlmReply> {
  let content = ''
  let reasoning = ''
  const calls = new ToolCallCollector()
  await forEachLine(body, (line) => {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (data === '[DONE]') return
    const chunk = JSON.parse(data) as StreamChunk
    if (chunk.error) {
      throw new Error(t('errors.builtin.failed', { detail: chunk.error.message ?? '' }))
    }
    const delta = chunk.choices?.[0]?.delta
    if (!delta) return
    if (delta.content) {
      content += delta.content
      onText(delta.content)
    }
    if (delta.reasoning_content) reasoning += delta.reasoning_content
    calls.add(delta.tool_calls)
  })
  return {
    content,
    toolCalls: calls.done(),
    raw: reasoning ? { reasoning_content: reasoning } : undefined
  }
}

async function send(
  server: EngineServer,
  body: object,
  onText?: (delta: string) => void,
  stop?: AbortSignal
): Promise<LlmReply> {
  let res: Response
  try {
    res = await fetch(`${server.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${server.apiKey}` },
      body: JSON.stringify(onText ? { ...body, stream: true } : body),
      signal: requestSignal(TIMEOUT_MS, stop)
    })
  } catch (error) {
    throwIfStopped(stop)
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new UnreachableError(t('errors.builtin.timeout'), { cause: error })
    }
    throw new UnreachableError(t('errors.builtin.stopped'), { cause: error })
  }

  if (onText && res.ok && res.body) return readStream(res.body, onText)
  const data = (await res.json().catch(() => ({}))) as CompletionResponse
  if (!res.ok) {
    const detail = data.error?.message ?? res.statusText
    if (/context|too long|exceed/i.test(detail)) {
      throw new Error(t('errors.builtin.tooLong'))
    }
    throw new Error(t('errors.builtin.failed', { detail }))
  }
  const message = data.choices?.[0]?.message
  const toolCalls: LlmToolCall[] = (message?.tool_calls ?? []).map((c) => ({
    id: c.id,
    name: c.function.name,
    arguments: parseArguments(c.function.arguments)
  }))
  return {
    content: message?.content ?? '',
    toolCalls,
    raw: message?.reasoning_content ? { reasoning_content: message.reasoning_content } : undefined
  }
}

// One short line from a model with its own sampling (the fine-tuned comment writer).
export async function writeLine(
  server: EngineServer,
  messages: LlmMessage[],
  sampling: object,
  maxTokens: number
): Promise<string> {
  const reply = await send(server, {
    messages: toOpenAiMessages(messages),
    stream: false,
    max_tokens: maxTokens,
    ...sampling
  })
  return reply.content
}

export async function chatCompletion(
  server: EngineServer,
  messages: LlmMessage[],
  options: LlmOptions = {}
): Promise<LlmReply> {
  const body = {
    messages: toOpenAiMessages(messages),
    stream: false,
    max_tokens: options.fast ? MAX_TOKENS_FAST : MAX_TOKENS,
    ...(options.fast ? SAMPLING_FAST : SAMPLING),
    ...(options.tools?.length ? { tools: toOpenAiTools(options.tools) } : {}),
    ...(options.jsonSchema
      ? {
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'reply', schema: boundStrings(options.jsonSchema) }
          }
        }
      : {}),
    // Fast background calls skip the model's thinking step.
    ...(options.fast ? { chat_template_kwargs: { enable_thinking: false } } : {})
  }
  const reply = await send(server, body, options.onText, options.signal)
  if (!reply.content.trim() && reply.toolCalls.length === 0 && !options.fast) {
    // Small models sometimes put the whole answer in their thinking; ask again without it.
    return send(
      server,
      { ...body, chat_template_kwargs: { enable_thinking: false } },
      options.onText,
      options.signal
    )
  }
  return reply
}
