import { describe, expect, it } from 'vitest'
import { buildQuery, type BuiltQuery } from '../src/main/search/query'
import { splitCompound, translate } from '../src/main/search/glossary'

const build = (question: string, gameName = 'Minecraft'): BuiltQuery =>
  buildQuery(question, { intent: 'how_to', gameName })

describe('search words from a question', () => {
  it('keeps the topic, without question words, the kind of question or the game', () => {
    const q = buildQuery('what changed for Jett in the latest valorant patch', {
      intent: 'patch_notes',
      gameName: 'VALORANT'
    })
    expect(q.topic).toBe('jett')
    expect(q.focus).toEqual(['jett'])
    expect(q.queries).toEqual(['jett', 'VALORANT patch notes jett'])
  })

  it('tries the ways wikis title pages, longest phrase first', () => {
    const q = build('how do I beat the ender dragon')
    expect(q.topic).toBe('ender dragon')
    expect(q.titles.slice(0, 2)).toEqual(['Ender Dragon', 'Ender dragon'])
    expect(build('who is the Echo of the Machinist').titles[0]).toBe('Echo of the Machinist')
    expect(q.titles).toContain('Dragon')
    expect(q.hints).toContain('strat')
  })

  it('makes plurals singular for titles', () => {
    expect(build('how do i find diamonds').titles).toEqual(
      expect.arrayContaining(['Diamonds', 'Diamond'])
    )
  })

  it('keeps "last" in a name but not in "latest patch"', () => {
    expect(build('how do I beat the last judge', 'Hollow Knight: Silksong').titles[0]).toBe(
      'Last Judge'
    )
    expect(
      buildQuery('silksong latest patch', {
        intent: 'patch_notes',
        gameName: 'Hollow Knight: Silksong',
        gameWords: ['silksong']
      }).topic
    ).toBe('')
  })

  it('translates common game words for English wikis', () => {
    expect(build('Wo finde ich Diamanten?').titles).toContain('Diamond')
    expect(build('Comment trouver des diamants ?').titles).toContain('Diamond')
    expect(build('كيف أجد الألماس في ماين كرافت؟', 'Minecraft').titles).toContain('Diamond')
    expect(build('माइनक्राफ्ट में हीरे कैसे ढूंढें?', 'Minecraft').titles).toContain('Diamond')
  })

  it('translates phrases and German compounds, in English word order', () => {
    expect(build('Wie baue ich ein Netherportal?').titles).toContain('Nether Portal')
    expect(build('كيف اصنع بوابة النذر؟').titles).toContain('Nether Portal')
    expect(build('Wie beschwöre ich den Mondherren?', 'Terraria').titles).toContain('Moon Lord')
    expect(build('como derrotar o olho de cthulhu', 'Terraria').titles).toContain('Eye of Cthulhu')
    expect(
      build('Wie besiege ich den Letzten Richter?', 'Hollow Knight: Silksong').titles
    ).toContain('Last Judge')
  })

  it('keeps names written in Latin letters inside an Arabic question', () => {
    const q = build('كيف أستدعي Moon Lord في تيراريا؟', 'Terraria')
    expect(q.titles[0]).toBe('Moon Lord')
    expect(q.hints).toContain('summon')
  })

  it('leaves out the game named in another script', () => {
    const q = buildQuery('ما الجديد في آخر تحديث فالورانت؟', {
      intent: 'latest_update',
      gameName: 'VALORANT',
      gameWords: ['فالورانت']
    })
    expect(q.topic).toBe('')
    expect(q.queries).toEqual(['VALORANT latest update'])
  })

  it('finds a version and whether the question is about a test version', () => {
    const q = buildQuery('terraria 1.4.5 patch notes', {
      intent: 'patch_notes',
      gameName: 'Terraria'
    })
    expect(q.version).toBe('1.4.5')
    expect(q.queries).toEqual(['Terraria patch notes 1.4.5'])
    expect(build('minecraft snapshot changes this week').wantsPreview).toBe(true)
    expect(build('minecraft changes this week').wantsPreview).toBe(false)
  })

  it('names the section a how-to question is about', () => {
    expect(build('what does a creeper drop').hints).toContain('drop')
    expect(build('Was droppt ein Creeper?').hints).toContain('drop')
    expect(build('where does the warden spawn').hints).toContain('spawn')
  })

  it('keeps an untranslated topic as written, for a search in the player language', () => {
    const q = buildQuery('من هي هورنت؟', { intent: 'lore', gameName: 'Hollow Knight: Silksong' })
    expect(q.topic).toBe('هورنت')
    expect(q.queries).toContain('Hollow Knight: Silksong هورنت')
  })

  it('gives no topic for small talk', () => {
    expect(build('thanks!').topic).toBe('')
    expect(build('Hallo, wie geht es dir?').topic).toBe('')
  })
})

describe('the word list', () => {
  it('knows words in each language', () => {
    expect(translate('diamanten')).toBe('diamond')
    expect(translate('الماس')).toBe('diamond')
    expect(translate('हीरे')).toBe('diamond')
    expect(translate('espada')).toBe('sword')
  })

  it('splits German compounds of two known words', () => {
    expect(splitCompound('mondherren')).toBe('moon lord')
    expect(splitCompound('netherportal')).toBe('nether portal')
    expect(splitCompound('haustier')).toBeUndefined()
  })
})
