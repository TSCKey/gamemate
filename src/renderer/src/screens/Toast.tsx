import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Settings } from '../../../preload/index.d'
import { t, useAppLanguage } from '../i18n'
import { speak, speakOrNotice } from '../voice/speak'
import { hush, say } from '../voice/natural'
import { watchScreen } from '../screen/watch'

// Transparent space around the bubble, so its shadow isn't clipped by the window edge.
const WINDOW_PADDING = 12

// A companion comment shown over the game. It never takes focus; clicking it dismisses it.
function Toast(): React.JSX.Element {
  const [text, setText] = useState('')
  // Told once, under a comment: it wasn't read aloud because no voice is downloaded.
  const [voiceNotice, setVoiceNotice] = useState(false)
  const [language, setLanguage] = useState<Settings['language']>('')
  useAppLanguage({ language })

  useEffect(() => {
    window.api.getSettings().then((s) => setLanguage(s.language))
    return window.api.onSettingsChanged((s) => setLanguage(s.language))
  }, [])
  const bubbleRef = useRef<HTMLDivElement>(null)

  // This window is also where GameMate's natural voice speaks, for every window. It is opened
  // when there is something to show, say or watch, and tells GameMate once it listens.
  useEffect(() => {
    const stopShow = window.api.toast.onShow(async (comment) => {
      setText(comment)
      setVoiceNotice(false)
      const settings = await window.api.getSettings()
      if (!settings.speakComments) return
      // The notice only where the pop-up surely shows (it may stay hidden over a fullscreen
      // game); otherwise the chat tells it later.
      if (settings.showComments && !settings.hideCommentsInFullscreen) {
        if (await speakOrNotice(comment, { comment: true })) setVoiceNotice(true)
      } else speak(comment, { comment: true })
    })
    let latest = 0
    const stopSay = window.api.voice.onSay(async (request) => {
      const mine = ++latest
      const said = await say(request).catch((error) => {
        console.error('Natural voice failed', error)
        return false
      })
      // Lets GameMate close this window again after a few quiet minutes.
      if (mine === latest) window.api.toast.doneSpeaking(!said)
    })
    const stopHush = window.api.voice.onHush(hush)
    // It also streams the game window while the companion watches the screen.
    const stopWatch = watchScreen()
    window.api.toast.ready()
    return () => {
      stopShow()
      stopSay()
      stopHush()
      stopWatch()
    }
  }, [])

  useLayoutEffect(() => {
    const bubble = bubbleRef.current
    if (!bubble) return
    const observer = new ResizeObserver(() =>
      window.api.toast.setHeight(bubble.offsetHeight + WINDOW_PADDING * 2)
    )
    observer.observe(bubble)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="toast" style={{ padding: WINDOW_PADDING }}>
      <div className="toast-bubble" ref={bubbleRef} onClick={() => window.api.toast.hide()}>
        <span className="toast-icon">🎮</span>
        <span dir="auto">
          {text}
          {voiceNotice && (
            <span className="toast-notice">{t('voiceNotice.downloadInSettings')}</span>
          )}
        </span>
      </div>
    </div>
  )
}

export default Toast
