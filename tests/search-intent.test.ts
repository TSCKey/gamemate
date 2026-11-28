import { describe, expect, it } from 'vitest'
import { classifyIntent, intentScores } from '../src/main/search/intent'
import { fold, guessLanguage, versionsIn, wholePhrases } from '../src/main/search/text'

// Examples here are not the benchmark's questions (scripts/search-bench/questions.json), so the
// cues are checked on wording they weren't written for.
describe('what kind of question it is', () => {
  it.each([
    ['patch notes for the newest season please', 'patch_notes'],
    ['did they buff the shotgun', 'patch_notes'],
    ['what has changed for Sage', 'patch_notes'],
    ['is there a hotfix for the crash', 'patch_notes'],
    ['when is the next season coming out', 'latest_update'],
    ["what's new this week", 'latest_update'],
    ['any news about the expansion?', 'latest_update'],
    ['how can I tame a wolf', 'how_to'],
    ['where do I find the blacksmith', 'how_to'],
    ['crafting recipe for a bed', 'how_to'],
    ['what happened to the old king', 'lore'],
    ['explain the ending', 'lore'],
    ['tier list for supports', 'build_meta'],
    ['best loadout for a sniper', 'build_meta'],
    ['which legends are overpowered right now', 'build_meta'],
    ['which guns are the strongest at the moment', 'build_meta']
  ])('English: "%s" is %s', (question, intent) => {
    expect(classifyIntent(question).intent).toBe(intent)
  })

  it.each([
    ['Gibt es neue Patchnotes?', 'patch_notes'],
    ['Wurde die Schrotflinte gebufft?', 'patch_notes'],
    ['Wann kommt die nächste Saison?', 'latest_update'],
    ['Wie bekomme ich einen Sattel?', 'how_to'],
    ['Wo finde ich den Schmied?', 'how_to'],
    ['Wer ist der König?', 'lore'],
    ['Was ist die beste Ausrüstung für Magier?', 'build_meta'],
    ['Welche Helden sind gerade am stärksten?', 'build_meta'],
    ['Wie geht es dir?', 'general']
  ])('German: "%s" is %s', (question, intent) => {
    expect(classifyIntent(question).intent).toBe(intent)
  })

  it.each([
    ['ما هي ملاحظات الباتش؟', 'patch_notes'],
    ['هل تمت تقوية السلاح؟', 'patch_notes'],
    ['شو تغير بالتحديث؟', 'patch_notes'],
    ['متى ينزل الموسم الجديد؟', 'latest_update'],
    ['كيف احصل على السرج؟', 'how_to'],
    ['وين القى الحداد؟', 'how_to'],
    ['ما هي قصة الملك؟', 'lore'],
    ['افضل سلاح للمبتدئين', 'build_meta'],
    ['كيف الحال؟', 'general']
  ])('Arabic: "%s" is %s', (question, intent) => {
    expect(classifyIntent(question).intent).toBe(intent)
  })

  it.each([
    ['Quoi de neuf dans la saison ?', 'latest_update'],
    ['Comment battre le boss final ?', 'how_to'],
    ['¿Cómo consigo una montura?', 'how_to'],
    ['¿Qué ha cambiado en el parche?', 'patch_notes'],
    ['Onde fica a caverna?', 'how_to'],
    ['Quais são as novidades?', 'latest_update'],
    ['Come sconfiggere il drago?', 'how_to'],
    ['Chi è il re?', 'lore'],
    ['सबसे अच्छा हथियार कौन सा है?', 'build_meta'],
    ['बॉस को कैसे हराएं?', 'how_to']
  ])('other languages: "%s" is %s', (question, intent) => {
    expect(classifyIntent(question).intent).toBe(intent)
  })

  it('reads Arabic words with "and", "in" or "the" written onto them', () => {
    // بالباتش = in the patch, والتحديثات = and the updates.
    expect(intentScores('شو صار بالباتش').patch_notes).toBeGreaterThan(0)
    expect(intentScores('والتحديثات').latest_update).toBeGreaterThan(0)
  })

  it('takes the stronger kind when two are named', () => {
    // "latest" alone would mean the newest update; "what changed" makes it the patch notes.
    expect(classifyIntent('what changed in the latest patch').intent).toBe('patch_notes')
    // "best way to" is a how-to, not a build.
    expect(classifyIntent('best way to farm gold').intent).toBe('how_to')
    // "build a" is something to make, not a build.
    expect(classifyIntent('how do I build a house').intent).toBe('how_to')
  })

  it('falls back to general when unsure, with the guess and a low confidence', () => {
    const unsure = classifyIntent('who is the strongest boss')
    expect(unsure.intent).toBe('general')
    expect(unsure.confidence).toBeLessThan(0.4)
    expect(['lore', 'build_meta']).toContain(unsure.guess)
    const nothing = classifyIntent('Silksong')
    expect(nothing).toEqual({ intent: 'general', confidence: 0, guess: 'general' })
  })

  it('does not take greetings with a real question for small talk', () => {
    expect(classifyIntent('hey, how do I unlock the second act?').intent).toBe('how_to')
    expect(classifyIntent('how are you supposed to beat this boss').intent).toBe('how_to')
    expect(classifyIntent('hi how are you').intent).toBe('general')
  })

  it('skips over a few words inside a phrase', () => {
    expect(intentScores('when does the winter event start').latest_update).toBeGreaterThan(0.79)
    expect(intentScores('Was hat sich für Jett geändert?').patch_notes).toBe(1)
  })

  it('matches whole words only', () => {
    // "patchwork" isn't "patch", "comet" isn't "come", "metal" isn't "meta".
    expect(classifyIntent('patchwork comet metal').intent).toBe('general')
  })
})

describe('text folding', () => {
  it('ignores accents, case and how Arabic letters are written', () => {
    expect(fold('Geändert')).toBe('geandert')
    expect(fold('أفضل')).toBe(fold('افضل'))
    expect(fold('إضعاف')).toBe(fold('اضعاف'))
    expect(fold('قصة')).toBe(fold('قصه'))
    expect(fold('متى')).toBe(fold('متي'))
    // Devanagari keeps its vowel signs.
    expect(fold('हीरे')).toBe('हीरे')
  })

  it('matches phrases as whole words in any script', () => {
    const pattern = wholePhrases(['पैच', 'patch'])
    expect(pattern.test('नया पैच')).toBe(true)
    expect(pattern.test('patchwork')).toBe(false)
  })

  it('guesses the language of a question', () => {
    expect(guessLanguage('Wo finde ich Diamanten?')).toBe('de')
    expect(guessLanguage('كيف أجد الألماس')).toBe('ar')
    expect(guessLanguage('हीरे कहाँ मिलते हैं')).toBe('hi')
    expect(guessLanguage('Comment trouver des diamants ?')).toBe('fr')
    expect(guessLanguage('how do I find diamonds')).toBe('en')
    expect(guessLanguage('Silksong')).toBe('en')
  })

  it('finds version numbers', () => {
    expect(versionsIn('terraria 1.4.5 patch notes')).toEqual(['1.4.5'])
    expect(versionsIn('Is 26.3. out? And v2.76a, Y11S4')).toEqual(['26.3', '2.76a', 'Y11S4'])
    expect(versionsIn('no version here')).toEqual([])
  })
})
