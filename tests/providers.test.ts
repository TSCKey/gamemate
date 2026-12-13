import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The online AIs' settings and keys, without Electron: a temporary data folder, and a stand-in for
// Windows' encryption that marks what it encrypted and can be broken.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-providers-'))
const windows = vi.hoisted(() => ({ available: true, broken: false }))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  safeStorage: {
    isEncryptionAvailable: () => windows.available,
    encryptString: (text: string) => Buffer.from(`locked:${text}`),
    decryptString: (data: Buffer) => {
      if (windows.broken || !data.toString().startsWith('locked:')) throw new Error('cannot read')
      return data.toString().slice('locked:'.length)
    }
  }
}))

const file = (name: string): string => join(userData, name)
const OLD_KEY = 'gemini-key.bin'

async function fresh(saved?: object): Promise<{
  settings: typeof import('../src/main/system/settings')
  secrets: typeof import('../src/main/system/secrets')
}> {
  vi.resetModules()
  if (saved) writeFileSync(file('settings.json'), JSON.stringify(saved))
  return {
    settings: await import('../src/main/system/settings'),
    secrets: await import('../src/main/system/secrets')
  }
}

beforeEach(() => {
  windows.available = true
  windows.broken = false
  for (const name of ['settings.json', OLD_KEY, 'key-gemini.bin', 'key-openai.bin'])
    rmSync(file(name), { force: true })
})

// What GameMate 0.5.2 saved for a player who used Gemini.
const BEFORE = {
  termsVersion: 3,
  geminiConsent: true,
  geminiModel: 'gemini-3.5-flash',
  answersEngine: 'auto',
  commentaryEngine: 'gemini',
  webSearch: true,
  consents: { gemini: '2026-11-01T10:00:00.000Z', search: '2026-11-02T10:00:00.000Z' }
}

describe('settings from before there were several online AIs', () => {
  it('keep Gemini as the player set it up', async () => {
    const { settings } = await fresh(BEFORE)
    const now = settings.getSettings()
    expect(now.providers.gemini).toMatchObject({
      consent: true,
      enabled: true,
      model: 'gemini-3.5-flash'
    })
    expect(now.providers.gemini.capabilities.vision).toBe(true)
    expect(now).toMatchObject({
      answersEngine: 'auto',
      commentaryEngine: 'gemini',
      webSearch: true
    })
    expect(now.consents.gemini).toBe('2026-11-01T10:00:00.000Z')
    expect(now).not.toHaveProperty('geminiConsent')
    expect(now).not.toHaveProperty('geminiModel')
  })

  it('agree to nothing for the player', async () => {
    const { settings } = await fresh(BEFORE)
    expect(settings.getSettings().providers.openai.consent).toBe(false)
    expect(settings.getSettings().providers.openrouter.consent).toBe(false)
    const { settings: other } = await fresh({ termsVersion: 3, geminiModel: 'gemini-3.5-flash' })
    expect(other.getSettings().providers.gemini.consent).toBe(false)
  })

  it('survive being saved and read again', async () => {
    const first = await fresh(BEFORE)
    first.settings.updateSettings({ detailedAnswers: true })
    first.settings.flushSettings()
    const { settings } = await fresh()
    expect(settings.getSettings().providers.gemini.model).toBe('gemini-3.5-flash')
    expect(settings.getSettings().consents.gemini).toBe('2026-11-01T10:00:00.000Z')
  })
})

describe('changing an online AI', () => {
  it('leaves the others as they are', async () => {
    const { settings } = await fresh(BEFORE)
    const now = settings.updateSettings({ providers: { openai: { consent: true } } })
    expect(now.providers.openai).toMatchObject({ consent: true, enabled: true, model: '' })
    expect(now.providers.gemini.model).toBe('gemini-3.5-flash')
    expect(Date.parse(now.consents.openai ?? '')).not.toBeNaN()
  })

  it('takes only known providers and sensible models', async () => {
    const { settings } = await fresh()
    const now = settings.updateSettings({
      providers: {
        evil: { consent: true },
        openrouter: { consent: true, model: 'https://evil.test/?x=1' },
        gemini: { consent: 'yes' }
      }
    })
    expect(Object.keys(now.providers).sort()).toEqual(['gemini', 'openai', 'openrouter'])
    expect(now.providers.openrouter.model).toBe('')
    expect(now.providers.gemini.consent).toBe(false)
  })

  it('needs consent before it can be used', async () => {
    const { settings } = await fresh()
    expect(settings.updateSettings({ answersEngine: 'openai' }).answersEngine).toBe('local')
    const set = settings.updateSettings({
      providers: { openai: { model: 'gpt-6-luna', enabled: true } }
    })
    expect(set.providers.openai).toMatchObject({ consent: false, enabled: false, model: '' })
  })

  it('sends only its own jobs back to this PC when the consent is withdrawn', async () => {
    const { settings } = await fresh(BEFORE)
    settings.updateSettings({
      providers: { openrouter: { consent: true, model: 'google/gemini-4-carbon' } },
      answersEngine: 'openrouter'
    })
    const now = settings.updateSettings({ providers: { gemini: { consent: false } } })
    expect(now.answersEngine).toBe('openrouter')
    expect(now.commentaryEngine).toBe('local')
    // Google searches go through Gemini.
    expect(now.webSearch).toBe(false)
    expect(now.consents.gemini).toBeUndefined()
    expect(now.providers.gemini).toMatchObject({ consent: false, enabled: false, model: '' })
  })

  it('keeps Auto only while some online AI is on', async () => {
    const { settings } = await fresh(BEFORE)
    expect(
      settings.updateSettings({ providers: { gemini: { enabled: false } } }).answersEngine
    ).toBe('local')
  })

  it('keeps every provider in the order, once', async () => {
    const { settings } = await fresh()
    expect(
      settings.updateSettings({ providerOrder: ['openrouter', 'openrouter', 'evil'] }).providerOrder
    ).toEqual(['openrouter', 'gemini', 'openai'])
  })
})

describe('what an OpenAI model can do', () => {
  it('follows from its name, since OpenAI’s list does not say', async () => {
    const { capabilitiesOf } = await import('../src/shared/providers')
    expect(capabilitiesOf('openai', 'gpt-6-luna').vision).toBe(true)
    expect(capabilitiesOf('openai', 'gpt-4o-mini').vision).toBe(true)
    expect(capabilitiesOf('openai', 'gpt-3.5-turbo').vision).toBe(false)
    expect(capabilitiesOf('openai', 'o3-mini').vision).toBe(false)
  })
})

describe('the keys', () => {
  it('are kept apart, one encrypted file each', async () => {
    const { secrets } = await fresh()
    secrets.setKey('openai', 'sk-openai')
    secrets.setKey('gemini', 'AIza-gemini')
    expect(readFileSync(file('key-openai.bin'), 'utf8')).toBe('locked:sk-openai')
    secrets.clearKey('openai')
    expect(secrets.getKey('openai')).toBeNull()
    expect(secrets.getKey('gemini')).toBe('AIza-gemini')
    secrets.clearAllKeys()
    expect(secrets.hasKey('gemini')).toBe(false)
  })

  it('take over the Gemini key from before', async () => {
    writeFileSync(file(OLD_KEY), 'locked:AIza-old')
    const { secrets } = await fresh()
    expect(secrets.getKey('gemini')).toBe('AIza-old')
    expect(existsSync(file(OLD_KEY))).toBe(false)
    expect(readFileSync(file('key-gemini.bin'), 'utf8')).toBe('locked:AIza-old')
  })

  it('leave the old file alone while Windows cannot read or encrypt it', async () => {
    writeFileSync(file(OLD_KEY), 'locked:AIza-old')
    windows.broken = true
    const first = await fresh()
    expect(first.secrets.getKey('gemini')).toBeNull()
    expect(existsSync(file(OLD_KEY))).toBe(true)
    windows.broken = false
    windows.available = false
    const second = await fresh()
    expect(second.secrets.getKey('gemini')).toBe('AIza-old')
    expect(existsSync(file(OLD_KEY))).toBe(true)
  })

  it('remove the old file too when the key is removed or replaced', async () => {
    writeFileSync(file(OLD_KEY), 'locked:AIza-old')
    const { secrets } = await fresh()
    secrets.clearKey('gemini')
    expect(existsSync(file(OLD_KEY))).toBe(false)
    expect((await fresh()).secrets.getKey('gemini')).toBeNull()
  })
})
