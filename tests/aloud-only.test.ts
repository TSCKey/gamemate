import { describe, expect, it } from 'vitest'
import type { Settings, SpeechModelStatus } from '../src/shared/types'
import { aloudProblem } from '../src/renderer/src/voice/aloudProblem'
import { setupI18n } from '../src/renderer/src/i18n'

setupI18n()
const settings = {
  language: 'en',
  voiceEngine: 'kokoro',
  kokoroVoice: 'af_heart',
  naturalVoice: 'F1',
  voiceVolume: 1
} as Settings
const models = (...installed: string[]): SpeechModelStatus[] =>
  ['kokoro', 'supertonic'].map((id) => ({ id, installed: installed.includes(id) })) as never

describe('why an answer that is only read aloud wouldn’t be heard', () => {
  it('is nothing with a voice for the language', () => {
    expect(aloudProblem(settings, models('kokoro'))).toBeNull()
  })

  it('isn’t claimed before the downloads are known', () => {
    expect(aloudProblem(settings, [])).toBeNull()
  })

  it('names the missing download, the wrong voice or the volume', () => {
    expect(aloudProblem(settings, models())).toMatch(/No voice is downloaded/)
    expect(aloudProblem({ ...settings, language: 'de' }, models('kokoro'))).toMatch(
      /Kokoro doesn’t speak .*Supertonic does/
    )
    expect(aloudProblem({ ...settings, voiceVolume: 0 }, models('kokoro'))).toMatch(
      /volume is at 0/
    )
  })
})
