import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveFollowUp } from '../src/main/search/followUp'
import { localEngine } from './helpers/engines'

const userData = mkdtempSync(join(tmpdir(), 'gamemate-follow-up-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  screen: {},
  desktopCapturer: {}
}))
vi.mock('koffi', () => ({ default: {} }))
const ai = vi.hoisted(() => ({ messages: [] as { role: string; content: string }[] }))
vi.mock('../src/main/ai/llm', () => ({
  complete: async (_engine: unknown, messages: { role: string; content: string }[]) => {
    ai.messages = messages.map((m) => ({ role: m.role, content: m.content }))
    return { content: 'Here you go.', toolCalls: [] }
  }
}))
const { ask } = await import('../src/main/ai/assistant')

const chat = (...turns: string[]): { role: 'user' | 'assistant'; content: string }[] =>
  turns.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content }))
const gameIn = (q: string): string | null => (/elden ring/i.test(q) ? 'Elden Ring' : null)
const resolved = (...turns: string[]): string =>
  resolveFollowUp(chat(...turns), { gameName: 'Terraria', gameIn }).question
const afterBoss = (question: string): string =>
  resolved('How do I beat the Moon Lord?', 'Use the Terra Blade.', question)

describe('a follow-up question', () => {
  it.each([
    ['what does it drop?', 'what does moon lord drop?'],
    ['how do I beat him?', 'how do I beat moon lord?'],
    ['how much health does it have?', 'how much health does moon lord have?'],
    ['what does that boss drop', 'what does moon lord drop'],
    ['can I beat it with the Star Wrath?', 'can I beat moon lord with the Star Wrath?'],
    ['tell me more', 'tell me more about moon lord?'],
    ['health?', 'health about moon lord?'],
    ['what about in expert mode?', 'How do I beat the Moon Lord in expert mode?'],
    ['and Skeletron?', 'How do I beat the Skeletron?']
  ])('is looked up with what it is about: %s', (question, whole) => {
    expect(afterBoss(question)).toBe(whole)
  })

  it.each([
    'how do I craft a zenith?',
    'and how do I craft a zenith?',
    'How do I craft a piston and use it?',
    'does the Twins drop souls when they die?',
    'is it possible to get wings?',
    'where is that sword from?',
    'whats the latest patch?',
    'what did this patch change?',
    'what should I do next?',
    'why does it crash?',
    'thank you, that worked',
    'thanks!'
  ])('is not what a question of its own is taken for: %s', (question) => {
    expect(afterBoss(question)).toBe(question)
  })

  it('is about the name the last answer gave, when the question asked for one', () => {
    const boss = 'who is the final boss?'
    expect(resolved(boss, 'The final boss is the Moon Lord.', 'how do I beat him?')).toBe(
      'how do I beat Moon Lord?'
    )
    expect(resolved('best sword?', 'Zenith is the best sword.', 'how do I craft it?')).toBe(
      'how do I craft Zenith?'
    )
    expect(resolved('which boss drops luminite', 'Moon Lord.', 'where does he spawn?')).toBe(
      'where does Moon Lord spawn?'
    )
    // The question named it: other names in the answer aren't what "he" means.
    expect(
      resolved('What is the moon lord?', 'A boss summoned with a Celestial Sigil.', 'is he hard?')
    ).toContain('moon lord')
  })

  it('may follow another follow-up, or a thank-you', () => {
    const piston = ['how do I craft a piston?', 'Planks.', 'and a sticky piston?', 'Slime.']
    expect(resolved(...piston, 'what is it used for?')).toContain('sticky piston')
    expect(afterBoss('thanks')).toBe('thanks')
    expect(
      resolved('How do I beat the Moon Lord?', 'x', 'thanks', 'np', 'what does he drop?')
    ).toBe('what does moon lord drop?')
  })

  it('stays with the game it is about, until another question changes the subject', () => {
    const malenia = ['how do I beat Malenia in Elden Ring?', 'Dodge.']
    const weak = [...malenia, 'what is she weak to?']
    expect(resolved(...weak)).toBe('what is malenia weak to? (Elden Ring)')
    expect(resolved(...weak, 'Frost.', 'where is she?')).toBe('where is malenia? (Elden Ring)')
    expect(resolved(...malenia, 'how do I craft a zenith?')).toBe('how do I craft a zenith?')
  })

  it.each([
    ['Wie besiege ich den Enderdrachen?', 'wie viel Leben hat er?', 'ender dragon'],
    ['Wie craftet man einen Kolben?', 'und einen klebrigen Kolben?', 'klebrigen Kolben'],
    ["Comment battre le dragon de l'ender ?", 'combien de vie ?', 'ender dragon'],
    ['Comment battre le wither ?', 'comment je le trouve ?', 'wither'],
    ['¿Cómo derroto al wither?', '¿dónde puedo encontrarlo?', 'wither'],
    ['Como derroto o wither?', 'o que ele solta?', 'wither'],
    ['Come sconfiggo il wither?', 'dove lo trovo?', 'wither'],
    ['Come sconfiggo il wither?', 'cosa lascia?', 'wither'],
    ['كيف أهزم Moon Lord؟', 'وفي وضع الخبير؟', 'كيف أهزم Moon Lord في وضع الخبير'],
    [
      'Moon Lord को कैसे हराएं?',
      'और एक्सपर्ट मोड में?',
      'Moon Lord को कैसे हराएं एक्सपर्ट मोड में'
    ],
    ['كيف اهزم التنين؟', 'كيف اهزمه؟', 'dragon'],
    ['एंडर ड्रैगन को कैसे हराएं?', 'उसे कहाँ ढूंढें?', 'ender dragon']
  ])('works in every language: %s %s', (first, question, about) => {
    expect(resolved(first, 'Ok.', question)).toContain(about)
  })

  it.each([
    ['Wie baue ich ein Netherportal?'],
    ['Où trouver des diamants ?'],
    ['¿dónde hay diamantes?'],
    ['onde encontro diamantes?'],
    ['dove trovo i diamanti?'],
    ['اين اجد الماس؟'],
    ['हीरे कहाँ मिलेंगे?']
  ])('is not a new question in another language: %s', (question) => {
    expect(afterBoss(question)).toBe(question)
  })

  it('leaves "this" to the screenshot when there is one', () => {
    const history = [...chat('How do I beat the wither?', 'Bow.'), { role: 'user', content: '' }]
    const last = (content: string): string =>
      resolveFollowUp([...history.slice(0, 2), { role: 'user', content, images: ['x'] }]).question
    expect(last('what does it drop?')).toBe('what does wither drop?')
    expect(last('where is this sword from?')).toBe('where is this sword from?')
  })
})

describe('answering a follow-up question', () => {
  const searched: string[] = []
  const context = (modpack: boolean): Parameters<typeof ask>[0] => ({
    engine: localEngine(),
    webLookup: false,
    game: {
      id: 'minecraft',
      name: 'Minecraft',
      minecraft: {
        recipeVersion: modpack ? null : '26.1',
        edition: 'Java Edition',
        modpack: modpack
          ? { name: 'Pack', path: 'C:/p', minecraftVersion: '1.21.1', loader: '', mods: [] }
          : null
      }
    } as never,
    modpackSearch: async (question) => {
      searched.push(question)
      return {
        status: 'nothing',
        findings: [],
        wiki: [],
        overrides: [],
        topic: 'machinist',
        unknown: ['machinist'],
        closest: [],
        looked: ['mods'],
        meant: null,
        ms: 1
      } as never
    }
  })
  beforeEach(() => {
    searched.length = 0
    ai.messages = []
  })

  it('shows the recipe asked about', async () => {
    const reply = await ask(
      context(false),
      chat('How do I craft a piston?', 'With planks.', 'and a sticky piston?')
    )
    expect(reply.recipes?.map((r) => r.item)).toEqual(['Sticky Piston'])
  })

  it('searches the modpack for it, and tells the AI what is meant beside the player’s words', async () => {
    await ask(
      context(true),
      chat('Who is the Echo of the Machinist?', 'A trader.', 'what does he sell?')
    )
    expect(searched).toEqual(['what does echo of the machinist sell?'])
    expect(ai.messages.at(-1)).toEqual({
      role: 'user',
      content:
        'what does he sell?\n\n(A follow-up. GameMate reads it as: "what does echo of the machinist sell?")'
    })
    await ask(
      context(false),
      chat('Who is the Machinist?', 'A trader.', 'how do I craft a piston?')
    )
    expect(ai.messages.at(-1)?.content).toBe('how do I craft a piston?')
  })

  it('lets the AI answer from the conversation when no source has it', async () => {
    const first = await ask(context(true), chat('Who is the Machinist?'))
    expect(first.content).not.toBe('Here you go.')
    const next = await ask(context(true), chat('Who is the Machinist?', 'Sells cogs.', 'why him?'))
    expect(next.content).toBe('Here you go.')
  })
})
