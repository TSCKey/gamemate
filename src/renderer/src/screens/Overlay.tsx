import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../../../preload/index.d'
import RecipeCard from '../components/RecipeCard'
import ReportLink from '../components/ReportLink'
import Pictures from '../components/Pictures'
import SearchSuggestions from '../components/SearchSuggestions'
import Sources from '../components/Sources'
import { errorMessage, useSettings } from '../hooks/useSettings'
import AnsweredByLabel from '../components/AnsweredByLabel'
import { answering } from '../hooks/answering'
import { isCloudProvider, PROVIDERS } from '../../../shared/providers'
import { localModelInfo, useLocalModels } from '../hooks/useLocalModels'
import { useGames } from '../hooks/useGames'
import { speak, speakOrNotice, stopSpeaking } from '../voice/speak'
import { aloudProblem } from '../voice/aloudProblem'
import { playCue, type Cue } from '../voice/cues'
import { useSpeechModels } from '../hooks/useSpeechModels'
import { useVoiceInput, type VoiceEvent } from '../voice/useVoiceInput'
import { t, useAppLanguage } from '../i18n'
import { withLatestScreenshotOnly } from '../../../shared/chat'

// Reopening after this long starts a new conversation instead of continuing the old one.
const FRESH_CONVERSATION_MS = 10 * 60 * 1000
// Transparent space around the panel, so its shadow isn't clipped by the window edge.
const WINDOW_PADDING = 24

function Overlay(): React.JSX.Element {
  const { settings, models, update } = useSettings()
  useAppLanguage(settings)
  const voiceShortcut = settings?.voiceShortcut ?? ''
  const games = useGames(settings)
  const gameName = games?.games.find((g) => g.id === settings?.currentGame)?.name
  const localModels = useLocalModels()
  const [history, setHistory] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  // The answer so far, while it is being written.
  const [written, setWritten] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Told once: the answer wasn't read aloud because no voice is downloaded.
  const [voiceNotice, setVoiceNotice] = useState(false)
  // The answer should have been read aloud, but the voice failed.
  const [unheard, setUnheard] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const lastActivity = useRef(0)
  // The AI model starts loading when the player begins a question (first key press, or the
  // microphone), once each time the window is opened: opening and closing it loads nothing.
  const warmed = useRef(false)
  const warmUp = (): void => {
    if (warmed.current) return
    warmed.current = true
    window.api.overlay.warmUp()
  }

  // Answers are only read aloud: the window hides for them, unless they couldn't be heard.
  const speechModels = useSpeechModels()
  const wantsAloud = settings?.answersAloudOnly ?? false
  const cantHear = settings && wantsAloud ? aloudProblem(settings, speechModels) : null
  const aloudOnly = wantsAloud && speechModels.length > 0 && !cantHear
  const cue = (sound: Cue): Promise<void> =>
    playCue(sound, settings?.voiceVolume ?? 1).catch((e) => console.error('No sound', e))

  const engine = settings?.answersEngine ?? 'local'
  const local = settings ? localModelInfo(settings, localModels, models) : null
  // Whether some AI is set up to answer (an online AI or Auto can work without a local model).
  const ai = settings && local ? answering(settings, local) : null
  const model = ai?.ready ? ai.name : ''
  // In "Disabled" mode GameMate doesn't look at the screen at all.
  const vision = (ai?.vision ?? false) && settings?.companionMode !== 'disabled'
  const useScreenshot = vision && (settings?.overlayScreenshot ?? false)
  const lastQuestion = [...history].reverse().find((m) => m.role === 'user')
  const lastAnswer = history.at(-1)?.role === 'assistant' ? history.at(-1) : undefined
  const answeredBy = lastAnswer?.answeredBy
  const listenRef = useRef<() => void>(() => {})
  const listenQuietlyRef = useRef<() => void>(() => {})

  const freshen = (): void => {
    warmed.current = false
    if (Date.now() - lastActivity.current > FRESH_CONVERSATION_MS) {
      setHistory([])
      setError(null)
    }
  }

  useEffect(
    () =>
      window.api.overlay.onShown((listen) => {
        freshen()
        inputRef.current?.focus()
        inputRef.current?.select()
        if (listen) listenRef.current()
      }),
    []
  )

  useEffect(() => window.api.overlay.onListen(() => listenRef.current()), [])
  useEffect(() => window.api.overlay.onListenQuietly(() => listenQuietlyRef.current()), [])
  useEffect(() => window.api.overlay.onUnheard(() => setUnheard(true)), [])

  // Grow and shrink the window with its content.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const observer = new ResizeObserver(() =>
      window.api.overlay.setHeight(panel.offsetHeight + WINDOW_PADDING * 2)
    )
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])

  // The question being answered, so ■ can take it back: the conversation as it was and the text.
  const asking = useRef<{ before: ChatMessage[]; text: string } | null>(null)

  const send = async (text: string = input, byVoice = false): Promise<void> => {
    const content = text.trim()
    if (!content || !model || thinking) return

    const mine = { before: history, text }
    asking.current = mine
    setError(null)
    setVoiceNotice(false)
    setUnheard(false)
    setThinking(true)
    lastActivity.current = Date.now()
    if (aloudOnly) window.api.overlay.hide()
    try {
      // The screenshot was taken when the shortcut was pressed, so it shows the game.
      const shot = useScreenshot ? await window.api.overlay.takeScreenshot() : null
      const next: ChatMessage[] = [
        ...history,
        { role: 'user', content, ...(shot ? { images: [shot.base64] } : {}) }
      ]
      if (asking.current !== mine) return
      setHistory(next)
      setInput('')
      const reply = await window.api.ask(withLatestScreenshotOnly(next), setWritten)
      // Stopped with ■ meanwhile: the conversation is already back to how it was.
      if (asking.current !== mine) return
      setHistory([...next, reply])
      const say = settings?.speakAnswers
      if (aloudOnly) speak(reply.content, { answer: true })
      else if (settings && (say === 'always' || (say === 'voice' && byVoice))) {
        speakOrNotice(reply.content).then((notice) => notice && setVoiceNotice(true))
      }
    } catch (e) {
      if (asking.current === mine) {
        setError(errorMessage(e))
        if (aloudOnly) speak(errorMessage(e), { answer: true })
      }
    } finally {
      if (asking.current === mine) {
        asking.current = null
        setWritten('')
        setThinking(false)
      }
      lastActivity.current = Date.now()
    }
  }

  // ■: the answer stops, the question goes back into the box to fix it.
  const stop = (): void => {
    const stopped = asking.current
    if (!stopped) return
    asking.current = null
    window.api.stopAsking()
    setHistory(stopped.before)
    setInput(stopped.text)
    setWritten('')
    setThinking(false)
    inputRef.current?.focus()
  }

  // Spoken questions are sent as soon as they're transcribed.
  // With answers only read aloud, sounds and the voice say what the window would show.
  const onVoice = (event: VoiceEvent): void | Promise<void> => {
    if (!aloudOnly) return
    if (event.type === 'failed') return speak(event.message, { answer: true })
    return cue(event.type === 'nothing' ? 'stopped' : event.type)
  }
  const voice = useVoiceInput(settings, (text) => send(text, true), onVoice)
  const listen = (): void => {
    warmUp()
    voice.toggle()
  }
  // The voice shortcut without the window: asks, or stops what is going on.
  const listenQuietly = (): void => {
    if (thinking) {
      stop()
      cue('stopped')
      return
    }
    freshen()
    // The window says what is missing: an AI model, or one that understands speech.
    if (!model || !voice.ready) window.api.overlay.show()
    if (model) listen()
  }
  useEffect(() => {
    listenRef.current = listen
    listenQuietlyRef.current = listenQuietly
  })

  const hide = (): void => {
    voice.cancel()
    stopSpeaking()
    window.api.overlay.hide()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      send()
    } else if (e.key === 'Escape') {
      hide()
    }
  }

  return (
    <div className="overlay" style={{ padding: WINDOW_PADDING }}>
      <div className="overlay-panel" ref={panelRef}>
        <div className="overlay-bar">
          <span className="overlay-handle" title={t('overlay.dragToMove')}>
            🎮
          </span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              if (e.target.value) warmUp()
            }}
            onKeyDown={onKeyDown}
            placeholder={
              !model
                ? t('overlay.openGamemateAndSetUp')
                : voice.status === 'listening'
                  ? t('overlay.listening')
                  : voice.status === 'transcribing'
                    ? t('overlay.workingOutWhatYouSaid')
                    : t('overlay.askGamemate')
            }
            disabled={!model || voice.status !== 'idle'}
            autoFocus
          />
          {thinking && (
            <button
              type="button"
              className="overlay-toggle overlay-stop"
              onClick={stop}
              title={t('app.stop')}
              aria-label={t('app.stop')}
            >
              ■
            </button>
          )}
          {voice.ready && (
            <button
              type="button"
              className={
                voice.status === 'listening'
                  ? 'overlay-toggle is-on is-listening'
                  : 'overlay-toggle'
              }
              style={
                voice.status === 'listening'
                  ? {
                      boxShadow: `0 0 0 ${Math.min(8, voice.level * 120)}px rgba(63, 185, 80, 0.35)`
                    }
                  : undefined
              }
              onClick={listen}
              disabled={!model || voice.status === 'transcribing' || thinking}
              title={
                voice.status === 'listening'
                  ? t('overlay.listeningClickToStop')
                  : t('overlay.askByVoice', { voiceShortcut })
              }
            >
              🎤
            </button>
          )}
          <button
            type="button"
            className={useScreenshot ? 'overlay-toggle is-on' : 'overlay-toggle'}
            onClick={() => update({ overlayScreenshot: !settings?.overlayScreenshot })}
            disabled={!vision}
            title={
              !vision
                ? t('overlay.thisModelCanTSee')
                : useScreenshot
                  ? t('overlay.screenshotOnGamemateSeesYour')
                  : t('overlay.screenshotOff')
            }
          >
            📷
          </button>
          {history.length > 0 && (
            <button
              type="button"
              className="overlay-toggle"
              onClick={() => setHistory([])}
              disabled={thinking}
              title={t('overlay.newConversation')}
            >
              ✕
            </button>
          )}
        </div>

        {(lastQuestion || thinking || error || voice.error || cantHear) && (
          <div className="overlay-body">
            {lastQuestion && (
              <div className="overlay-question" dir="auto">
                {lastQuestion.images?.length ? '📷 ' : ''}
                {lastQuestion.content}
              </div>
            )}
            {thinking && written && (
              <div className="overlay-answer" dir="auto">
                {written}
              </div>
            )}
            {thinking && !written && <div className="overlay-pending">{t('overlay.thinking')}</div>}
            {!thinking && lastAnswer && (
              <div className="overlay-answer" dir="auto">
                {lastAnswer.content}
                {lastAnswer.recipes?.map((r, i) => (
                  <RecipeCard key={i} recipe={r} />
                ))}
                <Pictures pictures={lastAnswer.pictures} />
                <Sources sources={lastAnswer.sources} />
                <SearchSuggestions html={lastAnswer.searchSuggestions} />
                {/* Another AI than the chosen one answered: which, and why. */}
                {engine !== 'auto' && lastAnswer.answeredBy?.reason && (
                  <AnsweredByLabel by={lastAnswer.answeredBy} />
                )}
                {/* The in-game window stays above all others, so it closes for the email. */}
                <ReportLink
                  question={lastQuestion?.content ?? ''}
                  answer={lastAnswer}
                  onOpened={hide}
                />
              </div>
            )}
            {!thinking && voiceNotice && !cantHear && (
              <div className="overlay-notice">{t('voiceNotice.downloadInSettings')}</div>
            )}
            {!thinking && (cantHear || unheard) && (
              <div className="overlay-notice">{cantHear ?? t('voiceNotice.voiceFailed')}</div>
            )}
            {(error || voice.error) && <div className="overlay-error">{error ?? voice.error}</div>}
          </div>
        )}
        <div className="overlay-footer">
          {isCloudProvider(engine) && (
            <span
              className="overlay-cloud"
              title={t('overlay.answersComeFrom', { provider: PROVIDERS[engine].name })}
            >
              ☁ {PROVIDERS[engine].name} ·{' '}
            </span>
          )}
          {engine === 'auto' && (
            <span className="overlay-cloud" title={t('overlay.picksForEachQuestion')}>
              {answeredBy
                ? isCloudProvider(answeredBy.provider)
                  ? t('overlay.autoOnline', { provider: PROVIDERS[answeredBy.provider].name })
                  : t('overlay.autoThisPc')
                : t('overlay.auto')}{' '}
              ·{' '}
            </span>
          )}
          {gameName && <span title={t('overlay.theGameGamemateHelpsWith')}>{gameName} · </span>}
          {voice.ready ? t('overlay.hintWithVoice', { voiceShortcut }) : t('overlay.hint')}
        </div>
      </div>
    </div>
  )
}

export default Overlay
