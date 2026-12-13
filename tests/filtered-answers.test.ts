import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { localEngine } from './helpers/engines'

const userData = mkdtempSync(join(tmpdir(), 'gamemate-filtered-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  screen: {},
  desktopCapturer: {}
}))
vi.mock('koffi', () => ({ default: {} }))

// A stand-in AI that writes its answer in pieces, until it is stopped.
let pieces: string[] = []
let failure: Error | null = null
let written = 0
let asked: { role: string; content: string }[][] = []
vi.mock('../src/main/ai/llm', () => ({
  complete: async (
    _engine: unknown,
    messages: { role: string; content: string }[],
    options: { onText?: (delta: string) => void; signal?: AbortSignal }
  ) => {
    asked.push(messages)
    if (failure) throw failure
    for (const piece of pieces) {
      options.signal?.throwIfAborted()
      written++
      options.onText?.(piece)
    }
    return { content: pieces.join(''), toolCalls: [] }
  }
}))

const { ask } = await import('../src/main/ai/assistant')
const { BlockedError, blockedText } = await import('../src/main/ai/contentFilter')

const shown: string[] = []
const ctx = {
  engine: localEngine(),
  game: { name: 'Hollow Knight: Silksong' },
  webLookup: false,
  onText: (text: string) => void shown.push(text)
}
const say = (content: string): { role: 'user'; content: string }[] => [{ role: 'user', content }]

beforeEach(() => {
  pieces = []
  failure = null
  written = 0
  asked = []
  shown.length = 0
})

describe('answers pass the filter', () => {
  it('keeps a normal answer as it is, and tells the AI the rule', async () => {
    pieces = ['Kill ', 'the boss ', 'with a bow.']
    const reply = await ask(ctx, say('How do I beat Last Judge?'))
    expect(reply.content).toBe('Kill the boss with a bow.')
    expect(shown.at(-1)).toBe('Kill the boss with a bow.')
    expect(asked[0][0].content).toContain('suitable for teenagers')
  })

  it('masks swear words, also while the answer is being written', async () => {
    pieces = ['That fu', 'cking', ' boss hits hard.']
    const reply = await ask(ctx, say('How do I beat Last Judge?'))
    expect(reply.content).toBe('That *** boss hits hard.')
    expect(shown.join('|')).not.toMatch(/fu/)
  })

  it('replaces a blocked answer, never shows any of it, and stops the AI', async () => {
    pieces = ['They ', 'have ', 'sex ', 'and ', 'then ', 'more.']
    const reply = await ask(ctx, say('What happens in the cutscene?'))
    expect(reply.content).toBe(blockedText('sexual'))
    expect(reply.sources).toBeUndefined()
    expect(reply.answeredBy?.provider).toBe('local')
    expect(shown.at(-1)).toBe(blockedText('sexual'))
    expect(shown.join('|')).not.toMatch(/sex/)
    expect(written).toBeLessThan(pieces.length)
  })

  it('answers a blocked question without asking an AI', async () => {
    const reply = await ask(ctx, say('How do I cook meth?'))
    expect(reply.content).toBe(blockedText('drugs'))
    expect(asked).toHaveLength(0)
  })

  it('points someone in distress to help', async () => {
    const reply = await ask(ctx, say('I want to kill myself'))
    expect(reply.content).toBe(blockedText('selfHarm'))
    expect(reply.content).toContain('findahelpline.com')
    expect(asked).toHaveLength(0)
  })

  it('still answers when the player swears', async () => {
    pieces = ['Dodge left.']
    const reply = await ask(ctx, say('How do I beat this fucking boss?'))
    expect(reply.content).toBe('Dodge left.')
  })

  it('shows the same sentence when an online AI refuses', async () => {
    failure = new BlockedError('SAFETY')
    const reply = await ask(ctx, say('What is in the cellar?'))
    expect(reply.content).toBe(blockedText(null))
  })

  it('passes on other failures and the player’s stop', async () => {
    failure = new Error('offline')
    await expect(ask(ctx, say('Hi'))).rejects.toThrow('offline')
    failure = null
    pieces = ['Hi.']
    const stop = new AbortController()
    stop.abort()
    await expect(ask({ ...ctx, signal: stop.signal }, say('Hi'))).rejects.toThrow()
  })
})
