import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cloudEngine } from './helpers/engines'

const userData = mkdtempSync(join(tmpdir(), 'gamemate-openai-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {}
}))

const client = await import('../src/main/ai/openai')
const { complete } = await import('../src/main/ai/llm')
const { isUnreachable } = await import('../src/main/ai/engines')
const { QuotaError } = await import('../src/main/ai/errors')
const { StoppedError } = await import('../src/main/ai/stop')

const openai = cloudEngine('openai', 'gpt-6-luna')
const openrouter = cloudEngine('openrouter', 'google/gemini-4-carbon', {
  vision: true,
  jsonSchema: true
})
const ask = [{ role: 'user' as const, content: 'How do I beat the Ender Dragon?' }]
const TOOL = {
  name: 'wiki_lookup',
  description: 'Looks something up.',
  parameters: { type: 'object', properties: { topic: { type: 'string' } }, required: ['topic'] }
}
const SCHEMA = { type: 'object', properties: { boss: { type: 'string' } }, required: ['boss'] }

type Answer = () => Response
interface Sent {
  url: string
  headers: Record<string, string>
  body: Record<string, unknown>
}
const sent: Sent[] = []

// Answers the requests in order (the last answer repeats), and keeps what was sent.
function answerWith(...answers: Answer[]): void {
  let i = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      sent.push({
        url: String(url),
        headers: init.headers as Record<string, string>,
        body: init.body ? JSON.parse(init.body as string) : {}
      })
      return answers[Math.min(i++, answers.length - 1)]()
    })
  )
}

const says =
  (content: string, extra: object = {}): Answer =>
  () =>
    Response.json({ choices: [{ message: { content, ...extra }, finish_reason: 'stop' }] })
const fails =
  (status: number, error: object = {}, headers: Record<string, string> = {}): Answer =>
  () =>
    Response.json({ error }, { status, headers })

// A stream of server-sent events, cut into small pieces the way networks do.
const streams =
  (events: (object | string)[], end: 'done' | 'cut' | 'stall' = 'done'): Answer =>
  () => {
    const lines = [
      ...events.map((e) => (typeof e === 'string' ? e : `data: ${JSON.stringify(e)}`)),
      ...(end === 'done' ? ['data: [DONE]'] : [])
    ]
    const bytes = new TextEncoder().encode(lines.map((line) => `${line}\n\n`).join(''))
    let at = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (at < bytes.length) return controller.enqueue(bytes.slice(at, (at += 7)))
        if (end === 'stall') return new Promise(() => {})
        controller.close()
      }
    })
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
  }
const delta = (d: object, finish: string | null = null): object => ({
  choices: [{ index: 0, delta: d, finish_reason: finish }]
})
const errorOf = (p: Promise<unknown>): Promise<unknown> => p.then(() => null).catch((e) => e)

beforeEach(() => {
  sent.length = 0
  client.setTimings({ retryMs: 1, idleMs: 45_000 })
  client.forgetRefusals()
})
afterEach(() => vi.unstubAllGlobals())

describe('a question to OpenAI', () => {
  it('goes to OpenAI with the key in a header, and asks it to store nothing', async () => {
    answerWith(says('Destroy the crystals first.'))
    const reply = await complete(openai, ask)
    expect(reply).toMatchObject({ content: 'Destroy the crystals first.', toolCalls: [] })
    expect(sent[0].url).toBe('https://api.openai.com/v1/chat/completions')
    expect(sent[0].headers.Authorization).toBe('Bearer key')
    expect(sent[0].body).toMatchObject({
      model: 'gpt-6-luna',
      store: false,
      reasoning_effort: 'low',
      messages: [{ role: 'user', content: 'How do I beat the Ender Dragon?' }]
    })
    expect(sent[0].body).not.toHaveProperty('provider')
    expect(sent[0].body).not.toHaveProperty('max_tokens')
  })

  it('sends screenshots as data addresses', async () => {
    answerWith(says('A creeper.'))
    await complete(openai, [{ role: 'user', content: 'What is this?', images: ['QUJD'] }])
    expect((sent[0].body.messages as { content: unknown }[])[0].content).toContainEqual({
      type: 'image_url',
      image_url: { url: 'data:image/jpeg;base64,QUJD' }
    })
  })

  it('leaves the thinking level out for models that have none', async () => {
    answerWith(says('Hi.'))
    await complete(cloudEngine('openai', 'gpt-4o'), ask)
    expect(sent[0].body).not.toHaveProperty('reasoning_effort')
  })
})

describe('a question to OpenRouter', () => {
  it('only goes to companies that do not collect it, and names no app', async () => {
    answerWith(says('Destroy the crystals first.'))
    await complete(openrouter, ask)
    expect(sent[0].url).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(sent[0].body).toMatchObject({
      model: 'google/gemini-4-carbon',
      provider: { data_collection: 'deny' },
      reasoning: { effort: 'low' }
    })
    expect(sent[0].body).not.toHaveProperty('store')
    expect(Object.keys(sent[0].headers).sort()).toEqual(['Authorization', 'Content-Type'])
  })
})

describe('answers while they are written', () => {
  it('arrive piece by piece, past OpenRouter’s keep-alive lines', async () => {
    answerWith(
      streams([
        ': OPENROUTER PROCESSING',
        delta({ role: 'assistant', content: '' }),
        delta({ content: 'Destroy the ' }),
        delta({ content: 'crystals – first.' }),
        delta({}, 'stop'),
        { choices: [], usage: { total_tokens: 12 } }
      ])
    )
    const written: string[] = []
    const reply = await complete(openrouter, ask, { onText: (d) => written.push(d) })
    expect(written).toEqual(['Destroy the ', 'crystals – first.'])
    expect(reply.content).toBe('Destroy the crystals – first.')
    expect(sent[0].body.stream).toBe(true)
  })

  it('put tool calls together, and the results go back under their ids', async () => {
    const call = (index: number, f: object, id?: string): object =>
      delta({ tool_calls: [{ index, ...(id ? { id, type: 'function' } : {}), function: f }] })
    answerWith(
      streams([
        call(0, { name: 'wiki_lookup', arguments: '' }, 'call_a'),
        call(0, { arguments: '{"topic":' }),
        call(1, { name: 'wiki_lookup', arguments: '{"topic":"Wither"}' }, 'call_b'),
        call(0, { arguments: '"Ender Dragon"}' }),
        delta({}, 'tool_calls')
      ]),
      says('Done.')
    )
    const reply = await complete(openai, ask, { tools: [TOOL], onText: () => {} })
    expect(reply.toolCalls).toEqual([
      { id: 'call_a', name: 'wiki_lookup', arguments: { topic: 'Ender Dragon' } },
      { id: 'call_b', name: 'wiki_lookup', arguments: { topic: 'Wither' } }
    ])
    await complete(openai, [
      ...ask,
      { role: 'assistant', content: '', toolCalls: reply.toolCalls, raw: reply.raw },
      { role: 'tool', name: 'wiki_lookup', content: 'A boss.', callId: 'call_a' },
      { role: 'tool', name: 'wiki_lookup', content: 'Another.', callId: 'call_b' }
    ])
    const called = (id: string, topic: string): object => ({
      id,
      type: 'function',
      function: { name: 'wiki_lookup', arguments: JSON.stringify({ topic }) }
    })
    expect((sent[1].body.messages as object[]).slice(1)).toEqual([
      {
        role: 'assistant',
        content: null,
        tool_calls: [called('call_a', 'Ender Dragon'), called('call_b', 'Wither')]
      },
      { role: 'tool', content: 'A boss.', tool_call_id: 'call_a' },
      { role: 'tool', content: 'Another.', tool_call_id: 'call_b' }
    ])
  })

  it('give a tool call without an id one, so its result can be matched', async () => {
    answerWith(says('', { tool_calls: [{ function: { name: 'wiki_lookup', arguments: '{bad' } }] }))
    const [call] = (await complete(openrouter, ask, { tools: [TOOL] })).toolCalls
    expect(call).toMatchObject({ name: 'wiki_lookup', arguments: {} })
    expect(call.id).toBeTruthy()
  })

  it('send back the thinking OpenRouter wants returned unchanged', async () => {
    const details = [{ type: 'reasoning.encrypted', data: 'abc', index: 0 }]
    const call = { index: 0, id: 'c1', function: { name: 'wiki_lookup', arguments: '{}' } }
    answerWith(
      streams([
        delta({ reasoning_details: details }),
        delta({ tool_calls: [call] }),
        delta({}, 'tool_calls')
      ]),
      says('Done.')
    )
    const reply = await complete(openrouter, ask, { tools: [TOOL], onText: () => {} })
    await complete(openrouter, [
      ...ask,
      { role: 'assistant', content: '', toolCalls: reply.toolCalls, raw: reply.raw },
      { role: 'tool', name: 'wiki_lookup', content: 'A boss.', callId: 'c1' }
    ])
    expect((sent[1].body.messages as object[])[1]).toMatchObject({ reasoning_details: details })
  })
})

describe('when the AI cannot answer', () => {
  const offline: Answer = () => {
    throw new TypeError('fetch failed')
  }
  const failsInside: Answer = () =>
    Response.json({ error: { code: 502, message: 'Provider returned error' } })

  it.each([
    ['too many requests', fails(429, { code: 'rate_limit_exceeded' })],
    ['no credit at OpenRouter', fails(402, { code: 402, message: 'Insufficient credits' })],
    ['a request that timed out there', fails(408)],
    ['an error on their side', fails(500)],
    ['overload', fails(503, {}, { 'Retry-After': '20' })],
    ['an unusual server error', fails(529)],
    ['no connection', offline],
    ['an error inside a 200 answer', failsInside]
  ])('%s counts as unreachable, so another AI can answer', async (_what, answer) => {
    answerWith(answer)
    expect(isUnreachable(await errorOf(complete(openrouter, ask)))).toBe(true)
  })

  it.each([
    ['a rejected key', 401],
    ['a refused request', 403],
    ['an unknown model', 404]
  ])('%s is the player’s to fix, so no other AI answers', async (_what, status) => {
    answerWith(fails(status, { message: 'Incorrect API key provided: sk-secret' }))
    const error = await errorOf(complete(openai, ask))
    expect(error).toBeInstanceOf(Error)
    expect(isUnreachable(error)).toBe(false)
    if (status === 401) expect((error as Error).message).not.toContain('sk-secret')
    expect(sent).toHaveLength(1)
  })

  it('waits as long as Retry-After says, in seconds or as a date', async () => {
    const secondsAsked = async (value?: string): Promise<number> => {
      answerWith(fails(429, {}, value ? { 'Retry-After': value } : {}))
      const error = await errorOf(complete(openai, ask))
      expect(error).toBeInstanceOf(QuotaError)
      return ((error as InstanceType<typeof QuotaError>).until - Date.now()) / 1000
    }
    expect(await secondsAsked('120')).toBeCloseTo(120, -1)
    expect(await secondsAsked(new Date(Date.now() + 300_000).toUTCString())).toBeCloseTo(300, -1)
    expect(await secondsAsked()).toBeCloseTo(60, -1)
  })

  it('tells no credit from too many questions', async () => {
    answerWith(fails(429, { type: 'insufficient_quota', code: 'credit_balance_exhausted' }))
    const error = await errorOf(complete(openai, ask))
    expect(error).toBeInstanceOf(QuotaError)
    expect((error as Error).message).toMatch(/credit/)
  })

  it('tries once more when it is only busy for a moment', async () => {
    answerWith(fails(503), says('Here you go.'))
    expect((await complete(openai, ask)).content).toBe('Here you go.')
    answerWith(fails(429, {}, { 'Retry-After': '0' }), says('And again.'))
    expect((await complete(openai, ask)).content).toBe('And again.')
  })

  it('counts an answer that breaks off, stalls or reports an error as unreachable', async () => {
    const half = delta({ content: 'Destroy the ' })
    const streamedError = (): Promise<unknown> =>
      errorOf(complete(openrouter, ask, { onText: () => {} }))
    answerWith(streams([half], 'cut'))
    expect(isUnreachable(await streamedError())).toBe(true)

    client.setTimings({ idleMs: 30 })
    answerWith(streams([half], 'stall'))
    expect(isUnreachable(await streamedError())).toBe(true)

    client.setTimings({ idleMs: 45_000 })
    const limit = {
      error: { code: 429, message: 'Rate limit exceeded' },
      choices: [{ delta: { content: '' }, finish_reason: 'error' }]
    }
    answerWith(streams([half, limit]))
    expect(await streamedError()).toBeInstanceOf(QuotaError)
  })

  it('stops at once with ■, which is not a reason to ask another AI', async () => {
    const stop = new AbortController()
    answerWith(streams([delta({ content: 'Destroy the ' })], 'stall'))
    const error = await errorOf(
      complete(openai, ask, {
        onText: () => setTimeout(() => stop.abort(new StoppedError()), 5),
        signal: stop.signal
      })
    )
    expect(error).toBeInstanceOf(StoppedError)
    expect(isUnreachable(error)).toBe(false)
  })
})

describe('replies in a fixed form', () => {
  const options = { jsonSchema: SCHEMA, fast: true }

  it('ask for the JSON schema', async () => {
    answerWith(says('{"boss":"Wither"}'))
    const reply = await complete(openai, ask, options)
    expect(JSON.parse(reply.content)).toEqual({ boss: 'Wither' })
    expect(sent[0].body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'reply', schema: SCHEMA }
    })
  })

  it('fall back to plain JSON where the schema is refused, and remember that', async () => {
    answerWith(
      fails(400, { message: "Invalid parameter: 'response_format' is not supported" }),
      says('Sure!\n```json\n{"boss":"Wither"}\n```')
    )
    expect(JSON.parse((await complete(openai, ask, options)).content)).toEqual({ boss: 'Wither' })
    expect(sent[1].body).not.toHaveProperty('response_format')
    expect(JSON.stringify(sent[1].body.messages)).toContain('boss')
    await complete(openai, ask, options)
    expect(sent).toHaveLength(3)
  })

  it('are asked for in words where the model has no schemas', async () => {
    answerWith(says('{"boss":"Wither"}'))
    await complete(cloudEngine('openrouter', 'some/model', { jsonSchema: false }), ask, options)
    expect(sent[0].body).not.toHaveProperty('response_format')
    expect(JSON.stringify(sent[0].body.messages)).toContain('JSON')
  })

  it('leave out the thinking level where that is refused', async () => {
    answerWith(fails(400, { message: "Unsupported parameter: 'reasoning_effort'" }), says('Hi.'))
    expect((await complete(openai, ask)).content).toBe('Hi.')
    expect(sent[1].body).not.toHaveProperty('reasoning_effort')
  })
})

describe('the models to choose from', () => {
  it('are OpenAI’s chat models, newest first', async () => {
    answerWith(() =>
      Response.json({
        data: [
          { id: 'gpt-4o', created: 10 },
          { id: 'gpt-6-luna', created: 30 },
          { id: 'gpt-6-luna-pro', created: 31 },
          { id: 'gpt-image-2', created: 32 },
          { id: 'text-embedding-3-large', created: 5 },
          { id: 'gpt-4o-realtime-preview', created: 12 },
          { id: 'gpt-4.1', created: 20, shutdown_date: '2020-01-01' }
        ]
      })
    )
    const models = await client.listProviderModels('openai', 'key')
    expect(models.map((m) => m.id)).toEqual(['gpt-6-luna', 'gpt-4o'])
    expect(sent[0].url).toBe('https://api.openai.com/v1/models')
  })

  it('are OpenRouter’s that can look things up, with what each can do', async () => {
    const model = (id: string, inputs: string[], supported: string[]): object => ({
      id,
      architecture: { input_modalities: inputs, output_modalities: ['text'] },
      supported_parameters: supported
    })
    const data = [
      model('z/sees', ['text', 'image'], ['tools', 'structured_outputs']),
      model('a/reads', ['text'], ['tools']),
      model('b/no-tools', ['text'], []),
      model('z/sees:batch', ['text', 'image'], ['tools'])
    ]
    answerWith(
      () => Response.json({ data: { label: 'x' } }),
      () => Response.json({ data })
    )
    const models = await client.listProviderModels('openrouter', 'key')
    expect(sent.map((s) => s.url)).toEqual([
      'https://openrouter.ai/api/v1/key',
      'https://openrouter.ai/api/v1/models'
    ])
    const can = { tools: true, streaming: true }
    expect(models).toEqual([
      { id: 'a/reads', capabilities: { ...can, vision: false, jsonSchema: false } },
      { id: 'z/sees', capabilities: { ...can, vision: true, jsonSchema: true } }
    ])
  })

  it('are not listed for a key OpenRouter does not know', async () => {
    answerWith(fails(401, { message: 'No cookie auth credentials found' }))
    const error = await errorOf(client.listProviderModels('openrouter', 'wrong'))
    expect((error as Error).message).toMatch(/OpenRouter rejected/)
  })
})
