import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Which AI answers, and which one after it, from real settings and (fake-encrypted) keys.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-chain-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(text),
    decryptString: (data: Buffer) => data.toString()
  }
}))

const engines = await import('../src/main/ai/engines')
const settings = await import('../src/main/system/settings')
const secrets = await import('../src/main/system/secrets')
const { QuotaError, UnreachableError } = await import('../src/main/ai/errors')
const { StoppedError } = await import('../src/main/ai/stop')
type Route = ReturnType<typeof engines.routeQuestion>

const can = { vision: true, tools: true, jsonSchema: true, streaming: true }
const setUp = (id: 'gemini' | 'openai' | 'openrouter', model: string, vision = true): void => {
  settings.updateSettings({
    providers: { [id]: { consent: true, model, capabilities: { ...can, vision } } }
  })
  secrets.setKey(id, `${id}-key`)
}
const names = (route: Route): string[] =>
  [route.engine, ...route.fallbacks].map((e) => e.providerId)
const QUICK = 'what does a creeper drop'
const HARD = 'how do I beat the ender dragon'

beforeEach(() => {
  settings.resetSettings()
  secrets.clearAllKeys()
  engines.clearRests()
  settings.updateSettings({ localBackend: 'ollama', model: 'qwen' })
})

describe('the AIs asked in turn', () => {
  it('stay on this PC when the player chose this PC', () => {
    setUp('openai', 'gpt-6-luna')
    expect(names(engines.routeQuestion(HARD, false, 1))).toEqual(['ollama'])
  })

  it('start with the chosen one, then the player’s order, and this PC last', () => {
    setUp('gemini', 'gemini-3.5-flash')
    setUp('openai', 'gpt-6-luna')
    setUp('openrouter', 'z-ai/glm')
    settings.updateSettings({
      answersEngine: 'openai',
      providerOrder: ['openrouter', 'openai', 'gemini']
    })
    expect(names(engines.routeQuestion(QUICK, false, 1))).toEqual([
      'openai',
      'openrouter',
      'gemini',
      'ollama'
    ])
  })

  it('leave out what the player has not agreed to, paused, or given no key', () => {
    setUp('gemini', 'gemini-3.5-flash')
    setUp('openai', 'gpt-6-luna')
    setUp('openrouter', 'z-ai/glm')
    settings.updateSettings({
      answersEngine: 'gemini',
      providers: { openai: { enabled: false } }
    })
    secrets.clearKey('openrouter')
    expect(names(engines.routeQuestion(QUICK, false, 1))).toEqual(['gemini', 'ollama'])
  })

  it('say so when the chosen one lost its key, instead of asking another', () => {
    setUp('gemini', 'gemini-3.5-flash')
    setUp('openai', 'gpt-6-luna')
    settings.updateSettings({ answersEngine: 'openai' })
    secrets.clearKey('openai')
    expect(() => engines.routeQuestion(QUICK, false, 1)).toThrow(/OpenAI/)
  })

  it('carry the key and the address of their own provider', () => {
    setUp('openrouter', 'z-ai/glm')
    settings.updateSettings({ answersEngine: 'openrouter' })
    expect(engines.routeQuestion(QUICK, false, 1).engine).toMatchObject({
      provider: 'openai',
      providerId: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'openrouter-key',
      model: 'z-ai/glm'
    })
  })
})

describe('Auto', () => {
  it('asks this PC first for quick questions, and the online AIs for the others', () => {
    setUp('gemini', 'gemini-3.5-flash')
    setUp('openai', 'gpt-6-luna')
    settings.updateSettings({ answersEngine: 'auto' })
    expect(names(engines.routeQuestion(QUICK, false, 1))).toEqual(['ollama', 'gemini', 'openai'])
    expect(names(engines.routeQuestion(HARD, false, 1))).toEqual(['gemini', 'openai', 'ollama'])
  })

  it('works with any one online AI', () => {
    setUp('openrouter', 'z-ai/glm')
    settings.updateSettings({ answersEngine: 'auto' })
    expect(names(engines.routeQuestion(HARD, false, 1))).toEqual(['openrouter', 'ollama'])
    settings.updateSettings({ model: '' })
    expect(names(engines.routeQuestion(QUICK, false, 1))).toEqual(['openrouter'])
  })
})

describe('a question with a screenshot', () => {
  it('only goes to AIs that can see it', () => {
    setUp('openrouter', 'deepseek/text', false)
    setUp('openai', 'gpt-6-luna')
    settings.updateSettings({ answersEngine: 'openrouter' })
    const route = engines.routeQuestion('what is this?', true, 1)
    expect(names(route)).toEqual(['openai', 'ollama'])
    expect(route.reason).toMatch(/OpenRouter/)
    // Without one, the chosen AI answers as always.
    expect(names(engines.routeQuestion(QUICK, false, 1))[0]).toBe('openrouter')
  })

  it('is refused with a reason when no AI can see', () => {
    setUp('openrouter', 'deepseek/text', false)
    settings.updateSettings({ answersEngine: 'openrouter', model: '' })
    expect(() => engines.routeQuestion('what is this?', true, 1)).toThrow(/screenshot/)
  })

  it('also keeps the companion from watching with an AI that cannot see', () => {
    setUp('openrouter', 'deepseek/text', false)
    settings.updateSettings({ commentaryEngine: 'openrouter' })
    expect(engines.engineFor('commentary').providerId).toBe('openrouter')
    expect(() => engines.engineFor('commentary', { vision: true })).toThrow(/screenshot/)
  })
})

describe('when an AI cannot answer', () => {
  const route = (): Route => {
    setUp('gemini', 'gemini-3.5-flash')
    setUp('openai', 'gpt-6-luna')
    settings.updateSettings({ answersEngine: 'openai' })
    return engines.routeQuestion(HARD, false, 1)
  }

  it('the next ones are asked, one after the other, and the answer says why', async () => {
    const asked: [string, string | undefined][] = []
    const onNext = vi.fn()
    const answer = await engines.askInOrder(
      route(),
      async (engine, reason) => {
        asked.push([engine.providerId, reason])
        if (engine.providerId !== 'ollama') throw new UnreachableError('busy')
        return 'Crystals first.'
      },
      { onNext }
    )
    expect(answer).toBe('Crystals first.')
    expect(asked.map(([id]) => id)).toEqual(['openai', 'gemini', 'ollama'])
    expect(asked[1][1]).toMatch(/OpenAI/)
    expect(asked[2][1]).toMatch(/Gemini/)
    // The half-written answer is cleared each time.
    expect(onNext).toHaveBeenCalledTimes(2)
  })

  it('a rejected key ends it', async () => {
    const ask = vi.fn(async () => {
      throw new Error('rejected the API key')
    })
    await expect(engines.askInOrder(route(), ask)).rejects.toThrow('rejected')
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('■ ends it, also while the second one is asked', async () => {
    const stop = new AbortController()
    const ask = vi.fn(async (engine: { providerId: string }) => {
      if (engine.providerId === 'openai') throw new UnreachableError('busy')
      stop.abort(new StoppedError())
      throw new UnreachableError('cut off')
    })
    await expect(
      engines.askInOrder(route(), ask as never, { signal: stop.signal })
    ).rejects.toThrow('cut off')
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('the last one’s error is shown when none could', async () => {
    await expect(
      engines.askInOrder(route(), async (engine) => {
        throw new UnreachableError(`no ${engine.providerId}`)
      })
    ).rejects.toThrow('no ollama')
  })

  it('one that is out of quota is asked last until then, but not for long', () => {
    vi.useFakeTimers()
    try {
      const { engine } = route()
      engines.noteFailure(engine, new QuotaError(Date.now() + 24 * 3_600_000, 'limit'))
      const now = engines.routeQuestion(HARD, false, 1)
      expect(names(now)).toEqual(['gemini', 'ollama', 'openai'])
      expect(now.reason).toMatch(/OpenAI/)
      vi.advanceTimersByTime(16 * 60_000)
      expect(names(engines.routeQuestion(HARD, false, 1))[0]).toBe('openai')
    } finally {
      vi.useRealTimers()
    }
  })
})
