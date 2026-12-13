// Which voice reads aloud right now, and whether it is reading an answer the player only hears
// (Settings → General → Read answers aloud only).
import type { Settings } from '../../shared/types'
import { pickVoice, type VoiceChoice } from '../../shared/voices'
import { hushToast } from '../windows/toast'
import { isSpeechModelInstalled } from './voiceModels'

export function chosenVoice(settings: Settings): VoiceChoice {
  return pickVoice({
    language: settings.language || 'en',
    engine: settings.voiceEngine,
    installed: {
      kokoro: isSpeechModelInstalled('kokoro'),
      supertonic: isSpeechModelInstalled('supertonic')
    },
    kokoroVoice: settings.kokoroVoice,
    supertonicVoice: settings.naturalVoice
  })
}

// Whether the player would hear an answer that is only read aloud.
export function canReadAloud(settings: Settings): boolean {
  return settings.voiceVolume > 0 && chosenVoice(settings).kind !== 'none'
}

let answer = false

export const readingAnswer = (): boolean => answer

// One thing is read at a time, so the latest replaces what was being read.
export function readingStarted(isAnswer: boolean): void {
  answer = isAnswer
}

// The voice finished or failed. True when the player didn't hear an answer because it failed.
export function readingDone(failed: boolean): boolean {
  const unheard = failed && answer
  answer = false
  return unheard
}

// The shortcut pressed while an answer is read aloud stops it. False when none is.
export function stopReadingAnswer(): boolean {
  if (!answer) return false
  answer = false
  hushToast()
  return true
}
