// Online AIs that speak OpenAI's Chat Completions: OpenAI itself and OpenRouter, used only when the
// player opts in and with their own key, which is sent in a header, never in the URL.
// See https://developers.openai.com/api/reference/resources/chat and
// https://openrouter.ai/docs/api-reference/overview
import {
  capabilitiesOf,
  PROVIDERS,
  type CloudModel,
  type CloudProvider
} from '../../shared/providers'
import { t } from '../system/i18n'
import { QuotaError, UnreachableError } from './errors'
import type { LlmEngine, LlmMessage, LlmOptions, LlmReply, LlmToolCall } from './llm'
import {
  parseArguments,
  ToolCallCollector,
  toOpenAiMessages,
  toOpenAiTools,
  type OpenAiToolCall,
  type ToolCallDelta
} from './openAiFormat'
import { requestSignal, throwIfStopped } from './stop'

const TIMEOUT_MS = 120_000
// Room for a little thinking plus the answer.
const MAX_TOKENS = 4096
const MAX_TOKENS_FAST = 2048

// How long to wait before asking again when the service is busy, and how long it may stay silent
// while it writes an answer. Changeable for tests.
const timings = { retryMs: 1500, idleMs: 60_000 }
export function setTimings(next: Partial<typeof timings>): void {
  Object.assign(timings, next)
}
// A wait this short is worth it; for a longer one the next AI is asked.
const SHORT_WAIT_MS = 3_000

interface ApiError {
  message?: string
  // OpenRouter: the HTTP status. OpenAI: a word.
  code?: string | number | null
  type?: string | null
}

interface Choice<M> {
  message?: M
  delta?: M
  finish_reason?: string | null
  error?: ApiError
}
interface Said {
  content?: string | null
  refusal?: string | null
  reasoning_details?: unknown[]
}
interface Completion {
  choices?: Choice<Said & { tool_calls?: Partial<OpenAiToolCall>[] }>[]
  error?: ApiError
}
interface Chunk {
  choices?: Choice<Said & { tool_calls?: ToolCallDelta[] }>[]
  error?: ApiError
}

// A request the service refused, with its status and explanation.
class RefusedError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detail: string
  ) {
    super(message)
  }
}

// OpenAI's "too many requests" answers that mean the account can't pay.
const NO_CREDIT = /insufficient_quota|credit_balance|spend_limit|usage_limit|billing/i
const NO_CREDIT_WAIT_MS = 15 * 60_000

function retryAfterMs(headers?: Headers): number | null {
  const value = headers?.get('retry-after')
  if (!value) return null
  const ms = /^\s*\d+(\.\d+)?\s*$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now()
  return Number.isFinite(ms) ? Math.max(0, ms) : null
}

// What a failed request means. "Unreachable" ones let the next AI answer; a rejected key, a refused
// request or an unknown model is the player's to fix.
function failure(provider: string, status: number, error?: ApiError, headers?: Headers): Error {
  const message = (error?.message ?? '').slice(0, 300)
  const detail = message ? `: ${message}` : ''
  const wait = retryAfterMs(headers)
  if (status === 401) return new Error(t('errors.cloud.badKey', { provider }))
  if (status === 403) return new Error(t('errors.cloud.notAllowed', { provider, detail }))
  if (
    status === 402 ||
    (status === 429 && NO_CREDIT.test(`${error?.code ?? ''} ${error?.type ?? ''}`))
  ) {
    return new QuotaError(
      Date.now() + (wait ?? NO_CREDIT_WAIT_MS),
      t('errors.cloud.noCredit', { provider })
    )
  }
  if (status === 429) {
    return new QuotaError(Date.now() + (wait ?? 60_000), t('errors.cloud.usageLimit', { provider }))
  }
  if (status === 408) return new UnreachableError(t('errors.cloud.timeout', { provider }))
  if (status >= 500) return new UnreachableError(t('errors.cloud.busy', { provider }))
  return new RefusedError(t('errors.cloud.error', { provider, status, detail }), status, message)
}

// An error sent inside an answer that started well: OpenRouter gives the status as its code.
const failureInside = (provider: string, error: ApiError): Error =>
  failure(provider, Number(error.code) || 502, error)

const pause = (ms: number, stop?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    stop?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(stop.reason)
    })
  })

// Who is asked, where, and with which key.
interface Service {
  name: string
  baseUrl: string
  apiKey: string | null
}

const serviceFor = (id: CloudProvider, apiKey: string | null, baseUrl?: string): Service => ({
  name: PROVIDERS[id].name,
  baseUrl: baseUrl ?? PROVIDERS[id].baseUrl ?? '',
  apiKey
})

// Sends one request, asking once more when the service is only busy for a moment. `signal` limits
// how long it may take; `stop` is the player's ■.
async function send(
  { name: provider, baseUrl, apiKey }: Service,
  path: string,
  body: object | undefined,
  signal: AbortSignal,
  stop?: AbortSignal
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    let res: Response
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        signal
      })
    } catch (error) {
      throwIfStopped(stop)
      throw new UnreachableError(
        t(signal.aborted ? 'errors.cloud.timeout' : 'errors.cloud.unreachable', { provider }),
        { cause: error }
      )
    }
    if (res.ok) return res
    const { error } = (await res.json().catch(() => ({}))) as { error?: ApiError }
    const failed = failure(provider, res.status, error, res.headers)
    const wait = retryAfterMs(res.headers) ?? (res.status >= 500 ? timings.retryMs : null)
    const worthIt = failed instanceof UnreachableError && wait !== null && wait <= SHORT_WAIT_MS
    if (attempt > 1 || !worthIt) throw failed
    await pause(wait, stop)
  }
}

// What a model turned out not to accept, so it isn't tried again on every question.
type Extra = 'schema' | 'reasoning'
const refusals = new Map<string, Set<Extra>>()
// For tests.
export function forgetRefusals(): void {
  refusals.clear()
}

// OpenAI's models that think before they answer.
const THINKS = /^(gpt-([5-9]|\d\d)|o\d)(?!.*chat)/

function requestFor(
  engine: LlmEngine,
  messages: LlmMessage[],
  options: LlmOptions,
  without: Set<Extra>
): { body: object; used: Set<Extra> } {
  const used = new Set<Extra>()
  const schema = options.jsonSchema
  const inForm = schema && engine.capabilities.jsonSchema && !without.has('schema')
  if (inForm) used.add('schema')
  const conversation: LlmMessage[] =
    schema && !inForm
      ? [
          ...messages,
          {
            role: 'system',
            content: `Reply with nothing but one JSON object that follows this JSON Schema:\n${JSON.stringify(schema)}`
          }
        ]
      : messages
  const limit = options.fast ? MAX_TOKENS_FAST : MAX_TOKENS
  const openai = engine.providerId === 'openai'
  const thinks = !without.has('reasoning') && (!openai || THINKS.test(engine.model))
  if (thinks) used.add('reasoning')
  const body = {
    model: engine.model,
    messages: toOpenAiMessages(conversation),
    ...(options.tools?.length && engine.capabilities.tools
      ? { tools: toOpenAiTools(options.tools) }
      : {}),
    ...(inForm
      ? { response_format: { type: 'json_schema', json_schema: { name: 'reply', schema } } }
      : {}),
    // Models think at a medium level or more unless told otherwise, which takes long.
    ...(openai
      ? {
          max_completion_tokens: limit,
          store: false,
          ...(thinks ? { reasoning_effort: 'low' } : {})
        }
      : {
          max_tokens: limit,
          // Only model companies that don't collect what players ask.
          provider: { data_collection: 'deny' },
          ...(thinks ? { reasoning: { effort: 'low' } } : {})
        })
  }
  return { body, used }
}

// Which extra a request was refused for, if it was one the answer can do without.
function refusedExtra(error: unknown, used: Set<Extra>): Extra | null {
  if (!(error instanceof RefusedError) || ![400, 404, 422].includes(error.status)) return null
  if (used.has('reasoning') && /reasoning/i.test(error.detail)) return 'reasoning'
  if (used.has('schema') && /response_format|schema|structured/i.test(error.detail)) return 'schema'
  return null
}

// The JSON object in a reply that may have words or a code block around it.
const onlyJson = (text: string): string => {
  const from = text.indexOf('{')
  const to = text.lastIndexOf('}')
  return from >= 0 && to > from ? text.slice(from, to + 1) : text
}

// Every tool call needs an id: its result is sent back under it.
const withIds = (calls: LlmToolCall[]): LlmToolCall[] =>
  calls.map((c, i) => ({ ...c, id: c.id || `call_${Date.now().toString(36)}_${i}` }))

const rawOf = (details: unknown[]): LlmReply['raw'] =>
  details.length ? { reasoning_details: details } : undefined

const noAnswer = (provider: string, reason?: string | null): Error =>
  new Error(t('errors.cloud.noAnswer', { provider, reason: reason ? ` (${reason})` : '' }))

async function answer(
  engine: LlmEngine,
  body: object,
  onText?: (delta: string) => void,
  stop?: AbortSignal
): Promise<LlmReply> {
  const id = engine.providerId as CloudProvider
  const service = serviceFor(id, engine.apiKey ?? null, engine.baseUrl)
  if (onText && engine.capabilities.streaming) return streamed(service, body, onText, stop)
  const provider = service.name
  const signal = requestSignal(TIMEOUT_MS, stop)
  const res = await send(service, '/chat/completions', body, signal, stop)
  const data = (await res.json().catch((error: unknown) => {
    throwIfStopped(stop)
    throw new UnreachableError(t('errors.cloud.unreachable', { provider }), { cause: error })
  })) as Completion
  const choice = data.choices?.[0]
  const error = data.error ?? choice?.error
  if (error) throw failureInside(provider, error)
  const said = choice?.message
  const content = said?.content || said?.refusal || ''
  if (!said || (!content && choice?.finish_reason === 'content_filter')) {
    throw noAnswer(provider, choice?.finish_reason)
  }
  if (content) onText?.(content)
  return {
    content,
    toolCalls: withIds(
      (said.tool_calls ?? []).map((c) => ({
        id: c.id,
        name: c.function?.name ?? '',
        arguments: parseArguments(c.function?.arguments ?? '')
      }))
    ),
    raw: rawOf(said.reasoning_details ?? [])
  }
}

// Reads the answer as it is written (server-sent events). It gives up only when the service stays
// silent too long, however long the whole answer takes.
async function streamed(
  service: Service,
  body: object,
  onText: (delta: string) => void,
  stop?: AbortSignal
): Promise<LlmReply> {
  const provider = service.name
  const silence = new AbortController()
  let timer = setTimeout(() => silence.abort(), timings.idleMs)
  const heard = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => silence.abort(), timings.idleMs)
  }
  const signal = stop ? AbortSignal.any([silence.signal, stop]) : silence.signal
  let content = ''
  let finished = ''
  const details: unknown[] = []
  const calls = new ToolCallCollector()
  const read = (line: string): void => {
    // Other lines are OpenRouter's keep-alive comments, or event names.
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (data === '[DONE]') {
      finished ||= 'stop'
      return
    }
    const chunk = JSON.parse(data) as Chunk
    const choice = chunk.choices?.[0]
    const error = chunk.error ?? choice?.error
    if (error) throw failureInside(provider, error)
    if (choice?.finish_reason) finished = choice.finish_reason
    const text = choice?.delta?.content || choice?.delta?.refusal
    if (text) {
      content += text
      onText(text)
    }
    details.push(...(choice?.delta?.reasoning_details ?? []))
    calls.add(choice?.delta?.tool_calls)
  }
  try {
    const res = await send(service, '/chat/completions', { ...body, stream: true }, signal, stop)
    if (!res.body) throw noAnswer(provider)
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    // Stop reading at once on silence or ■, whatever the network layer does with the signal.
    signal.addEventListener('abort', () => void reader.cancel().catch(() => {}))
    let buffer = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        heard()
        buffer += value
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ''
        lines.forEach(read)
      }
      if (buffer.trim()) read(buffer)
    } finally {
      void reader.cancel().catch(() => {})
    }
  } catch (error) {
    throwIfStopped(stop)
    if (silence.signal.aborted) {
      throw new UnreachableError(t('errors.cloud.timeout', { provider }), { cause: error })
    }
    // The connection dropped, or a piece of the answer was garbled.
    if (error instanceof TypeError || error instanceof SyntaxError) {
      throw new UnreachableError(t('errors.cloud.unreachable', { provider }), { cause: error })
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
  // A cancelled read ends like a finished one.
  throwIfStopped(stop)
  if (silence.signal.aborted) throw new UnreachableError(t('errors.cloud.timeout', { provider }))
  // Without its ending, the answer was cut off: half an answer is not an answer.
  if (!finished) throw new UnreachableError(t('errors.cloud.unreachable', { provider }))
  const toolCalls = withIds(calls.done())
  if (!content && !toolCalls.length && finished === 'content_filter') {
    throw noAnswer(provider, finished)
  }
  return { content, toolCalls, raw: rawOf(details) }
}

// One turn of the conversation with the player's OpenAI or OpenRouter model.
export async function chatWithProvider(
  engine: LlmEngine,
  messages: LlmMessage[],
  options: LlmOptions = {}
): Promise<LlmReply> {
  const model = `${engine.providerId}:${engine.model}`
  const without = refusals.get(model) ?? new Set<Extra>()
  refusals.set(model, without)
  for (;;) {
    const { body, used } = requestFor(engine, messages, options, without)
    try {
      const reply = await answer(engine, body, options.onText, options.signal)
      return options.jsonSchema ? { ...reply, content: onlyJson(reply.content) } : reply
    } catch (error) {
      // Each extra is dropped at most once, so this ends.
      const extra = refusedExtra(error, used)
      if (!extra) throw error
      without.add(extra)
    }
  }
}

// OpenAI's list has every kind of model; these don't chat through Chat Completions.
const NOT_FOR_CHAT =
  /audio|realtime|transcribe|tts|image|search|instruct|codex|cyber|embed|moderation|deep-research|-pro\b/

interface ModelEntry {
  id: string
  created?: number
  shutdown_date?: string | null
  architecture?: { input_modalities?: string[]; output_modalities?: string[] }
  supported_parameters?: string[]
}

// The models the player's key can use, which also checks the key.
export async function listProviderModels(id: CloudProvider, apiKey: string): Promise<CloudModel[]> {
  const get = async (path: string, key: string | null): Promise<ModelEntry[]> => {
    const res = await send(serviceFor(id, key), path, undefined, requestSignal(30_000))
    const { data } = (await res.json()) as { data?: unknown }
    return Array.isArray(data) ? (data as ModelEntry[]) : []
  }
  if (id !== 'openrouter') {
    return (await get('/models', apiKey))
      .filter(
        (m) =>
          /^(gpt-|o\d|chatgpt-)/.test(m.id) &&
          !NOT_FOR_CHAT.test(m.id) &&
          !(m.shutdown_date && Date.parse(m.shutdown_date) < Date.now())
      )
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
      .map((m) => ({ id: m.id, capabilities: capabilitiesOf(id, m.id) }))
  }
  // OpenRouter's model list is public, so the key is checked on its own.
  await get('/key', apiKey)
  return (
    (await get('/models', null))
      // GameMate's lookups need tools; batch models answer hours later.
      .filter(
        (m) =>
          m.supported_parameters?.includes('tools') &&
          (m.architecture?.output_modalities ?? ['text']).includes('text') &&
          !m.id.endsWith(':batch') &&
          PROVIDERS.openrouter.modelPattern.test(m.id)
      )
      .map((m) => ({
        id: m.id,
        capabilities: {
          vision: m.architecture?.input_modalities?.includes('image') ?? false,
          tools: true,
          jsonSchema: m.supported_parameters?.includes('structured_outputs') ?? false,
          streaming: true
        }
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  )
}
