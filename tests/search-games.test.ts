import { describe, expect, it } from 'vitest'
import {
  editDistance,
  knownGames,
  nameKey,
  resolveGame,
  type KnownGame
} from '../src/main/search/games'

const games = knownGames([
  { id: 'minecraft', name: 'Minecraft' },
  { id: 'steam-105600', name: 'Terraria' },
  { id: 'steam-2357570', name: 'Overwatch® 2' },
  { id: 'steam-1145360', name: 'Hades II' },
  { id: 'steam-588650', name: 'Dead Cells' }
])
const byId = (id: string): KnownGame => games.find((g) => g.id === id)!
const minecraft = byId('minecraft')
const terraria = byId('steam-105600')

const resolved = (question: string, current = minecraft): string | undefined =>
  resolveGame(question, current, games).game?.name

describe('which game a question is about', () => {
  it('is the current game unless the question names another', () => {
    const result = resolveGame('how do I find diamonds', minecraft, games)
    expect(result).toMatchObject({ by: 'current', other: false, confidence: 1 })
    expect(result.game?.id).toBe('minecraft')
  })

  it('takes a game named in the question, by its name or a short form', () => {
    expect(resolved('latest valorant patch')).toBe('VALORANT')
    expect(resolved('cs2 latest update')).toBe('Counter-Strike 2')
    expect(resolved('ow2 mercy changes', terraria)).toBe('Overwatch® 2')
    expect(resolved('is bg3 worth it')).toBe("Baldur's Gate 3")
    const named = resolveGame('what changed in rocket league', minecraft, games)
    expect(named).toMatchObject({ by: 'name', other: true, matched: ['rocket league'] })
  })

  it('counts short forms that are also words only next to a game word', () => {
    expect(resolved('val patch notes')).toBe('VALORANT')
    expect(resolved('best champions in lol')).toBe('League of Legends')
    expect(resolved('lol this boss is hard', terraria)).toBe('Terraria')
    // "Rocket League" is not League of Legends.
    expect(resolved('rocket league patch')).toBe('Rocket League')
  })

  it('reads names in Arabic and Hindi, with Arabic prefixes', () => {
    expect(resolved('ما هي ملاحظات التحديث الأخيرة لأوفرواتش؟')).toBe('Overwatch® 2')
    expect(resolved('ما الجديد في آخر تحديث فالورانت؟')).toBe('VALORANT')
    expect(resolved('كيف أجد الألماس في ماين كرافت؟', terraria)).toBe('Minecraft')
    expect(resolved('वैलोरेंट का नया पैच क्या है?')).toBe('VALORANT')
  })

  it('accepts a typo in a longer name, but not a common word', () => {
    const typo = resolveGame('wht changd in the newest valorent patch', terraria, games)
    expect(typo).toMatchObject({ by: 'fuzzy', other: true })
    expect(typo.game?.name).toBe('VALORANT')
    expect(resolved('minecarft enchanting', terraria)).toBe('Minecraft')
    expect(resolved('silksnog bosses')).toBe('Hollow Knight: Silksong')
    // A minecart is a minecart, in Terraria too.
    expect(resolved('how do I get a minecart', terraria)).toBe('Terraria')
    // Short names need the exact spelling.
    expect(resolved('dota2 meta')).toBe('Minecraft')
  })

  it('keeps the current game when the question names it with another', () => {
    expect(resolved('is minecraft better than terraria', terraria)).toBe('Terraria')
    expect(resolved('is minecraft better than terraria', minecraft)).toBe('Minecraft')
  })

  it('knows other ways to write a game from its name alone', () => {
    expect(resolved('hades boons tier list')).toBe('Hades II')
    expect(byId('steam-588650').aliases).toContain('dead cells')
    // The player's own game keeps its name and id, with the well-known short forms.
    expect(byId('steam-2357570').aliases).toContain('ow2')
  })

  it('works without a current game', () => {
    expect(resolveGame('hello', null, games)).toMatchObject({ game: null, by: 'none' })
  })
})

describe('name helpers', () => {
  it('compares names without marks and punctuation', () => {
    expect(nameKey("Baldur's Gate™ 3")).toBe('baldurs gate 3')
    expect(nameKey('Counter-Strike 2')).toBe('counter strike 2')
  })

  it('counts edits, with a swap of neighbours as one', () => {
    expect(editDistance('valorent', 'valorant')).toBe(1)
    expect(editDistance('silksnog', 'silksong')).toBe(1)
    expect(editDistance('fortnite', 'fortnight', 2)).toBe(3)
    expect(editDistance('abc', 'abcdef', 2)).toBe(3)
  })
})
