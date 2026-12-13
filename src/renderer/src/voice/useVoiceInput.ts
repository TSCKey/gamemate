import { useCallback, useEffect, useRef, useState } from 'react'
import type { Settings } from '../../../preload/index.d'
import { recordQuestion, type Recording } from './recorder'
import { preloadSpeechModel, setSpeechIdleSeconds, transcribe } from './speech'
import { stopSpeaking } from './speak'
import { t } from '../i18n'
import { useSpeechModels } from '../hooks/useSpeechModels'
import { canListen, listenProblem } from '../../../shared/speech'
import { languageInfo } from '../../../shared/languages'

export type VoiceStatus = 'idle' | 'listening' | 'transcribing'

export type VoiceEvent =
  | { type: 'listening' | 'heard' | 'nothing' }
  // With the sentence that tells the player what went wrong.
  | { type: 'failed'; message: string }

// Microphone → text. `ready` is false until voice input is on and its model is downloaded.
export function useVoiceInput(
  settings: Settings | null,
  onText: (text: string) => void,
  // For a window that isn't visible: what happens, to make it heard.
  onEvent?: (event: VoiceEvent) => void | Promise<void>
): {
  ready: boolean
  status: VoiceStatus
  level: number
  error: string | null
  toggle: () => void
  cancel: () => void
} {
  const models = useSpeechModels()
  const [status, setStatus] = useState<VoiceStatus>('idle')
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const recording = useRef<Recording | null>(null)
  // While the microphone opens, a second press doesn't start another recording.
  const starting = useRef(false)
  const onTextRef = useRef(onText)
  const onEventRef = useRef(onEvent)
  useEffect(() => {
    onTextRef.current = onText
    onEventRef.current = onEvent
  })

  const freeAfter = settings?.freeModelsAfter
  useEffect(() => setSpeechIdleSeconds(freeAfter), [freeAfter])

  const language = settings?.language || 'en'
  const model = models.find((m) => m.id === settings?.speechModel)
  const repo = model?.repo ?? ''
  const ready = !!settings?.voiceInput && canListen(model, language)

  // With voice input on but nothing that can listen (no model yet, or 0.1.3's English-only one
  // in another language), say why instead of ignoring the shortcut.
  const problem = settings?.voiceInput ? listenProblem(model, language) : null
  const why =
    problem === 'englishOnly'
      ? t('useVoiceInput.englishOnly', { language: languageInfo(language).sentenceName })
      : problem === 'notDownloaded'
        ? t('useVoiceInput.notDownloaded')
        : null

  const start = useCallback(async () => {
    if (starting.current) return
    starting.current = true
    const fail = (message: string): void => {
      setError(message)
      void onEventRef.current?.({ type: 'failed', message })
    }
    setError(null)
    stopSpeaking()
    try {
      const rec = await recordQuestion(
        (l) => setLevel(l),
        () => onEventRef.current?.({ type: 'listening' })
      )
      recording.current = rec
      starting.current = false
      setStatus('listening')
      // The model loads while the player speaks, not when GameMate starts: it takes several
      // hundred MB of memory, which it gives back after a few minutes without voice questions.
      preloadSpeechModel(repo)
      const audio = await rec.result
      // cancel() has already let go of it.
      const cancelled = recording.current !== rec
      recording.current = null
      setLevel(0)
      if (!audio) {
        setStatus('idle')
        if (!cancelled) void onEventRef.current?.({ type: 'nothing' })
        return
      }
      setStatus('transcribing')
      void onEventRef.current?.({ type: 'heard' })
      const text = await transcribe(repo, audio, language)
      setStatus('idle')
      // Whisper writes "[BLANK_AUDIO]" or similar when it hears nothing useful.
      const clean = text.replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim()
      if (clean) onTextRef.current(clean)
      else fail(t('useVoiceInput.sorryIDidnTCatch'))
    } catch (e) {
      recording.current = null
      starting.current = false
      setStatus('idle')
      setLevel(0)
      fail(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? t('useVoiceInput.gamemateIsNotAllowedTo')
          : e instanceof Error
            ? e.message
            : String(e)
      )
    }
  }, [repo, language])

  const toggle = useCallback(() => {
    if (!ready) {
      if (why) setError(why)
      return
    }
    if (recording.current) recording.current.stop()
    else if (status === 'idle') start()
  }, [ready, start, status, why])

  const cancel = useCallback(() => {
    recording.current?.cancel()
    recording.current = null
  }, [])

  return { ready, status, level, error, toggle, cancel }
}
