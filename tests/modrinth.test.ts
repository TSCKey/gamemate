import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  modrinth,
  ModrinthError,
  MODRINTH_USER_AGENT,
  project,
  resetModrinth,
  versionsByHash
} from '../src/main/games/mods/modrinth'

const reply = (body: unknown, headers: Record<string, string> = {}, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })

beforeEach(() => resetModrinth())

describe('the Modrinth client', () => {
  it('names GameMate (not the player) and saves answers for a while', async () => {
    const fetcher = vi.fn(async () =>
      reply({ id: 'p1', slug: 'arcana', title: 'Arcana', description: 'Magic' })
    )
    const first = await modrinth('/project/arcana', { fetcher })
    const again = await modrinth('/project/arcana', { fetcher })
    expect(first).toEqual(again)
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.modrinth.com/v2/project/arcana')
    expect((init.headers as Record<string, string>)['User-Agent']).toBe(MODRINTH_USER_AGENT)
    expect(MODRINTH_USER_AGENT).toBe('TSCKey/gamemate/1.0 (https://github.com/TSCKey/gamemate)')
  })

  it('waits for the rate limit to reset, or gives up when that is far off', async () => {
    const fetcher = vi.fn(async () =>
      reply({}, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '0.05' })
    )
    await modrinth('/a', { fetcher })
    const started = Date.now()
    await modrinth('/b', { fetcher })
    expect(Date.now() - started).toBeGreaterThanOrEqual(40)
    const later = vi.fn(async () =>
      reply({}, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '60' })
    )
    await modrinth('/c', { fetcher: later })
    await expect(modrinth('/d', { fetcher: later })).rejects.toThrow('rate limit')
    expect(later).toHaveBeenCalledTimes(1)
  })

  it('stops on 429 and on errors, and when the player stops', async () => {
    const limited = vi.fn(async () => reply({}, { 'retry-after': '30' }, 429))
    await expect(modrinth('/x', { fetcher: limited })).rejects.toBeInstanceOf(ModrinthError)
    resetModrinth()
    const missing = vi.fn(async () => reply({ error: 'not found' }, {}, 404))
    await expect(modrinth('/y', { fetcher: missing })).rejects.toMatchObject({ status: 404 })
    const controller = new AbortController()
    const hang = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))
        )
    )
    const pending = modrinth('/z', {
      fetcher: hang as unknown as typeof fetch,
      signal: controller.signal
    })
    controller.abort(new Error('stopped'))
    await expect(pending).rejects.toThrow('stopped')
  })

  it('looks files up by fingerprint in one request, sending only the fingerprints', async () => {
    const calls: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        if (init.body) calls.push(JSON.parse(String(init.body)))
        return reply({ ['a'.repeat(40)]: { id: 'v', project_id: 'p', version_number: '1.0' } })
      })
    )
    try {
      const found = await versionsByHash(['a'.repeat(40), 'a'.repeat(40), 'not-a-hash'])
      expect(found['a'.repeat(40)].project_id).toBe('p')
      expect(calls).toEqual([{ hashes: ['a'.repeat(40)], algorithm: 'sha1' }])
      await expect(project('x')).resolves.toBeDefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
