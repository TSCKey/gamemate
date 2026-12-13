// One interface over the AI engines: the models on this PC (GameMate's own engine or Ollama) and,
// if the player opts in, Google Gemini, OpenAI and OpenRouter. Callers build a provider-neutral conversation; each adapter translates it.
import { chatOnce, type OllamaMessage } from './ollamaClient'
import {
  GeminiRequestError,
  generate,
  type GeminiContent,
  type GeminiPart,
  type GeminiRequest
} from './gemini'
import { chatCompletion } from './llamaClient'
import { withEngine } from './llamaEngine'
import { chatWithProvider } from './openai'
import { t } from '../system/i18n'
import { PROVIDERS, type Capabilities, type CloudProvider } from '../../shared/providers'

// How an engine is talked to: GameMate's built-in engine (llama.cpp), an Ollama install, Google's
// Gemini API, or OpenAI's Chat Completions (OpenAI itself and OpenRouter).
export type Provider = 'builtin' | 'ollama' | 'gemini' | 'openai'

export interface LlmToolCall {
  id?: string
  name: string
  arguments: Record<string, unknown>
}

export type LlmMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string; images?: string[] }
  // raw: the provider's own copy of this turn, sent back unchanged (Gemini thought signatures).
  | { role: 'assistant'; content: string; toolCalls?: LlmToolCall[]; raw?: unknown }
  | { role: 'tool'; name: string; content: string; callId?: string }

export interface LlmTool {
  name: string
  description: string
  // JSON Schema for the arguments.
  parameters: object
}

export interface LlmOptions {
  tools?: LlmTool[]
  // JSON Schema the reply must follow.
  jsonSchema?: object
  // Skip slow reasoning (used for frequent background checks).
  fast?: boolean
  // Receives the answer's text as it is written (engines that can stream it).
  onText?: (delta: string) => void
  // Aborted when the player stops the answer: the request is closed.
  signal?: AbortSignal
}

export interface LlmReply {
  content: string
  toolCalls: LlmToolCall[]
  raw?: unknown
}

export interface LlmEngine {
  provider: Provider
  // Who runs it: 'openai' and 'openrouter' share an adapter.
  providerId: 'builtin' | 'ollama' | CloudProvider
  // Built-in: the catalog id (see localModels.ts). The others: the model name.
  model: string
  // What the model can do; a job only goes to an engine that fits it.
  capabilities: Capabilities
  // Online AIs only.
  apiKey?: string
  // The Chat Completions address.
  baseUrl?: string
}

async function viaOllama(
  model: string,
  messages: LlmMessage[],
  options: LlmOptions
): Promise<LlmReply> {
  const converted: OllamaMessage[] = messages.map((m) => {
    switch (m.role) {
      case 'system':
        return { role: 'system', content: m.content }
      case 'user':
        return {
          role: 'user',
          content: m.content,
          ...(m.images?.length ? { images: m.images } : {})
        }
      case 'assistant':
        return {
          role: 'assistant',
          content: m.content,
          ...(m.toolCalls?.length
            ? {
                tool_calls: m.toolCalls.map((c) => ({
                  function: { name: c.name, arguments: c.arguments }
                }))
              }
            : {})
        }
      case 'tool':
        return { role: 'tool', tool_name: m.name, content: m.content }
    }
  })
  const reply = await chatOnce(model, converted, {
    tools: options.tools?.map((t) => ({
      type: 'function' as const,
      function: { name: t.name, description: t.description, parameters: t.parameters as never }
    })),
    format: options.jsonSchema,
    ...(options.fast ? { think: false } : {}),
    onText: options.onText,
    signal: options.signal
  })
  return {
    content: reply.content,
    toolCalls: (reply.tool_calls ?? []).map((c) => ({
      name: c.function.name,
      arguments: c.function.arguments ?? {}
    }))
  }
}

// Gemini's response schema uses OpenAPI-style upper-case types.
function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema)
  if (typeof schema !== 'object' || schema === null) return schema
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'type' && typeof value === 'string') out.type = value.toUpperCase()
    else if (key === 'properties' && typeof value === 'object' && value !== null) {
      out.properties = Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, toGeminiSchema(v)])
      )
    } else out[key] = toGeminiSchema(value)
  }
  return out
}

// Gemini 3 and later think at "high" unless told otherwise, which made answers take half a
// minute or more. Low is Google's setting for quick answers. (Not combined with a JSON schema:
// the companion's checks ask for one and don't need it.)
function thinksHigh(model: string): boolean {
  const version = /^gemini-(\d+)/.exec(model)
  return !!version && Number(version[1]) >= 3
}

async function viaGemini(
  apiKey: string,
  model: string,
  messages: LlmMessage[],
  options: LlmOptions
): Promise<LlmReply> {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content)
  const contents: GeminiContent[] = []
  for (const m of messages) {
    if (m.role === 'user') {
      const parts: GeminiPart[] = [{ text: m.content }]
      for (const data of m.images ?? [])
        parts.push({ inlineData: { mimeType: 'image/jpeg', data } })
      contents.push({ role: 'user', parts })
    } else if (m.role === 'assistant') {
      if (m.raw) contents.push(m.raw as GeminiContent)
      else {
        contents.push({
          role: 'model',
          parts: [
            ...(m.content ? [{ text: m.content }] : []),
            ...(m.toolCalls ?? []).map((c) => ({
              functionCall: { ...(c.id ? { id: c.id } : {}), name: c.name, args: c.arguments }
            }))
          ]
        })
      }
    } else if (m.role === 'tool') {
      const part: GeminiPart = {
        functionResponse: {
          ...(m.callId ? { id: m.callId } : {}),
          name: m.name,
          response: { result: m.content }
        }
      }
      // Results of one turn's calls go together in a single user turn.
      const last = contents.at(-1)
      if (last?.role === 'user' && last.parts.every((p) => p.functionResponse))
        last.parts.push(part)
      else contents.push({ role: 'user', parts: [part] })
    }
  }

  const request: GeminiRequest = {
    ...(system.length ? { systemInstruction: { parts: [{ text: system.join('\n\n') }] } } : {}),
    contents,
    ...(options.tools?.length
      ? {
          tools: [
            {
              functionDeclarations: options.tools.map((t) => ({
                name: t.name,
                description: t.description,
                parametersJsonSchema: t.parameters
              }))
            }
          ]
        }
      : {}),
    ...(options.jsonSchema
      ? {
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: toGeminiSchema(options.jsonSchema) as object
          }
        }
      : thinksHigh(model)
        ? { generationConfig: { thinkingConfig: { thinkingLevel: 'low' } } }
        : {})
  }
  const content = await generate(apiKey, model, request, options.signal, options.onText).catch(
    (error: unknown) => {
      // A model that refuses the low thinking level answers without it.
      if (
        request.generationConfig?.thinkingConfig &&
        error instanceof GeminiRequestError &&
        error.status === 400 &&
        /thinking/i.test(error.detail)
      ) {
        return generate(
          apiKey,
          model,
          { ...request, generationConfig: undefined },
          options.signal,
          options.onText
        )
      }
      throw error
    }
  )
  return {
    // Thought summaries are not part of the answer.
    content: content.parts
      .filter((p) => p.text && !p.thought)
      .map((p) => p.text)
      .join(''),
    toolCalls: content.parts
      .filter((p) => p.functionCall)
      .map((p) => ({
        id: p.functionCall?.id,
        name: p.functionCall?.name ?? '',
        arguments: p.functionCall?.args ?? {}
      })),
    raw: content
  }
}

export async function complete(
  engine: LlmEngine,
  messages: LlmMessage[],
  options: LlmOptions = {}
): Promise<LlmReply> {
  if (engine.provider === 'builtin') {
    return withEngine(engine.model, (server) => chatCompletion(server, messages, options))
  }
  if (engine.provider === 'ollama') return viaOllama(engine.model, messages, options)
  if (!engine.apiKey) {
    const provider = PROVIDERS[engine.providerId as CloudProvider].name
    throw new Error(t('errors.cloud.addKey', { provider }))
  }
  if (engine.provider === 'gemini') {
    return viaGemini(engine.apiKey, engine.model, messages, options)
  }
  return chatWithProvider(engine, messages, options)
}
