// Speech recognition models and GameMate's voice.
import { handle } from '../system/security'
import { getSettings, updateSettings } from '../system/settings'
import { hushToast, sayInToast } from '../windows/toast'
import {
  downloadSpeechModel,
  isSpeechModelId,
  removeSpeechModel,
  speechModelStatuses
} from '../voice/voiceModels'
import { chosenVoice, readingAnswer, readingStarted } from '../voice/aloud'
import { isKokoroVoice } from '../../shared/voices'

export function registerVoiceHandlers(): void {
  handle('voice:models', () => speechModelStatuses())
  // 'noVoice' the first time the chat or a pop-up asks (options.notice) while the chosen voice
  // isn't downloaded, so it can tell the player once why nothing is read aloud. options.answer is
  // an answer the player only hears, options.comment one of the companion's comments. With
  // options.kokoroVoice the Voice settings play a sample of that Kokoro voice, without choosing it.
  handle('voice:speak', (_event, text: unknown, options: unknown): 'noVoice' | undefined => {
    if (typeof text !== 'string') return
    const asked = (options ?? {}) as Record<string, unknown>
    // An answer the player only hears isn't talked over by the companion.
    if (asked.comment === true && readingAnswer()) return
    const sample = asked.kokoroVoice
    const settings = isKokoroVoice(sample)
      ? { ...getSettings(), voiceEngine: 'kokoro' as const, kokoroVoice: sample }
      : getSettings()
    const language = settings.language || 'en'
    const choice = chosenVoice(settings)
    // The natural voices run in the pop-up window. With no voice for the language (or not
    // downloaded) nothing is read aloud.
    const { voiceVolume: volume, voiceRate: speed } = settings
    if (choice.kind === 'none') {
      const notice = asked.notice === true
      if (choice.reason !== 'notDownloaded' || !notice || settings.voiceNoticeShown) return
      updateSettings({ voiceNoticeShown: true })
      return 'noVoice'
    }
    if (settings.voiceNoticeShown) updateSettings({ voiceNoticeShown: false })
    readingStarted(asked.answer === true)
    if (choice.kind === 'kokoro') {
      sayInToast({ engine: 'kokoro', text, voice: choice.voice, speed, volume, language })
    } else {
      sayInToast({ engine: 'supertonic', text, voice: choice.voice, speed, volume, language })
    }
    return undefined
  })
  handle('voice:stop', () => hushToast())
  handle('voice:download', (_event, id: unknown) => {
    if (isSpeechModelId(id)) downloadSpeechModel(id)
  })
  handle('voice:remove', (_event, id: unknown) =>
    isSpeechModelId(id) ? removeSpeechModel(id) : undefined
  )
}
