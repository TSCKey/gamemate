import type { Settings, SpeechModelStatus } from '../../../preload/index.d'
import { languageInfo } from '../../../shared/languages'
import { t } from '../i18n'
import { VOICE_NAMES, voiceHint } from './voiceHint'

// Why the player wouldn't hear an answer that is only read aloud, in a sentence for them; null
// when they would (or the voice models aren't known yet).
export function aloudProblem(settings: Settings, models: SpeechModelStatus[]): string | null {
  if (!models.length) return null
  const language = settings.language || 'en'
  const installed = (id: string): boolean => models.some((m) => m.id === id && m.installed)
  const hint = voiceHint({
    language,
    engine: settings.voiceEngine,
    installed: { kokoro: installed('kokoro'), supertonic: installed('supertonic') },
    kokoroVoice: settings.kokoroVoice,
    supertonicVoice: settings.naturalVoice
  })
  if (hint.kind === 'cantSpeak' && hint.other) {
    return t('voicePanel.cantSpeakLanguage', {
      voice: VOICE_NAMES[settings.voiceEngine],
      language: languageInfo(language).sentenceName,
      other: VOICE_NAMES[hint.other]
    })
  }
  if (hint.kind !== 'ready') return t('voiceNotice.downloadInSettings')
  return settings.voiceVolume > 0 ? null : t('voiceNotice.volumeIsZero')
}
