import { EventEmitter } from 'events'
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makePack } from './fixtures/pack'

// Searching the modpack in use while GameMate runs: what it says before the pack is read, which
// pages it looks at and in which order. Websites are stubs; nothing goes online.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-pack-service-'))
vi.mock('electron', () => ({ app: { getPath: () => userData }, shell: {} }))
const worker = vi.hoisted(() => ({ started: 0 }))
vi.mock('../src/main/games/mods/build.worker?nodeWorker', () => ({
  default: () => {
    worker.started++
    return new EventEmitter()
  }
}))
writeFileSync(
  join(userData, 'settings.json'),
  JSON.stringify({ deviceConsent: true, modpackIndex: true, webLookup: true })
)

const { searchModpack } = await import('../src/main/games/mods/service')
const { buildPackIndex } = await import('../src/main/games/mods/packIndex')

const asked: string[] = []
let mods: { project_id: string; title: string }[] = []

beforeEach(() => {
  asked.length = 0
  mods = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = decodeURIComponent(String(input))
      asked.push(url)
      const json = (body: unknown): Response =>
        new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
      if (url.includes('/v2/search')) return json({ hits: mods })
      if (url.includes('/v2/project/'))
        return json({ slug: 'arcana', title: 'Arcana', description: 'Rituals.', body: '' })
      if (url.includes('modrinth')) return json({})
      return json(['', [], [], []])
    })
  )
})
afterEach(() => vi.unstubAllGlobals())

const ready = async (): Promise<string> => {
  const instance = makePack()
  await buildPackIndex({ instance, cacheDir: join(userData, 'mod-index'), language: 'en_us' })
  return instance
}

describe('searching the modpack in use', () => {
  it('says the pack is still being read, not that nothing was found', async () => {
    const answer = await searchModpack(makePack(), 'echo of mechanist', { webLookup: false })
    expect(answer.status).toBe('building')
    await vi.waitFor(() => expect(worker.started).toBe(1))
  })

  it('answers from the pack’s files without going online', async () => {
    const answer = await searchModpack(await ready(), 'echo of mechanist', { webLookup: false })
    expect(answer).toMatchObject({
      status: 'ok',
      meant: 'Echo of The Machinist',
      topic: 'echo of mechanist',
      looked: ['pack']
    })
    expect(answer.findings[0].title).toBe('Echo of The Machinist')
    expect(asked).toEqual([])
  })

  it('reads the mod’s page on Modrinth when neither its files nor a wiki say how', async () => {
    mods = [{ project_id: 'x1', title: 'Arcana' }]
    const answer = await searchModpack(await ready(), 'what is the book of binding wisp', {
      webLookup: true
    })
    expect(answer.findings[0].mod?.name).toBe('Arcana')
    expect(answer.findings[0].hasSteps).toBe(false)
    expect(answer.modPage?.source?.url).toBe('https://modrinth.com/mod/arcana')
  })

  it('looks at a wiki for mods and Modrinth for a name the pack doesn’t have', async () => {
    mods = [{ project_id: 'x2', title: 'Something Else Entirely' }]
    const answer = await searchModpack(await ready(), 'who is the echo of zorblaxian', {
      webLookup: true
    })
    expect(answer).toMatchObject({
      status: 'nothing',
      findings: [],
      unknown: ['zorblaxian'],
      looked: ['pack', 'modWikis', 'modrinth']
    })
    // Modrinth's nearest mod isn't taken for the thing asked about.
    expect(answer.modPage).toBeUndefined()
    // Only the name goes online, not the question.
    for (const url of asked) expect(url).not.toContain('who is')
  })

  it('sends nothing for small talk', async () => {
    await searchModpack(await ready(), 'thanks mate zorblaxian', { webLookup: true })
    expect(asked.filter((u) => u.includes('zorblaxian'))).toEqual([])
  })
})
