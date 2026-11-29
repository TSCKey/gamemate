// The notice in the main window when a new GameMate version is out: which version, when it was
// released, the start of its notes (as published, in the player's language when translated),
// and buttons to read everything, download, restart to install, or put it off. It only shows in
// GameMate's own window, never over a game, and nothing restarts unless the player presses
// "Restart and update".
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UpdateState } from '../../../preload/index.d'
import { notesExcerpt } from '../../../shared/updates'
import { isLanguageCode, languageInfo } from '../../../shared/languages'
import { Notes, PatchNotesWindow } from './PatchNotesWindow'
import { Progress } from './ModelsPanel'
import { formatSize } from '../hooks/useLocalModels'
import { formatDate, percent, problemText, releaseTitle } from '../updates'
import { t } from '../i18n'

export function UpdateActions({
  state,
  onNotes
}: {
  state: UpdateState
  onNotes?: () => void
}): React.JSX.Element {
  const { latest, releaseUrl } = state
  return (
    <>
      {state.status === 'available' && (
        <button type="button" className="primary" onClick={() => window.api.updates.download()}>
          {state.problem === 'download' || state.problem === 'corrupt'
            ? t('updates.tryAgain')
            : t('updates.download')}
        </button>
      )}
      {state.status === 'downloading' && (
        <button type="button" onClick={() => window.api.updates.cancel()}>
          {t('updates.cancel')}
        </button>
      )}
      {state.status === 'ready' && (
        <button type="button" className="primary" onClick={() => window.api.updates.install()}>
          {t('generalPanel.restartAndUpdate')}
        </button>
      )}
      {onNotes && !!state.notes?.length && (
        <button type="button" onClick={onNotes}>
          {t('updates.whatsNewIn', { version: latest })}
        </button>
      )}
      {releaseUrl && (
        <button
          type="button"
          className="link-button"
          onClick={() => window.api.openSource(releaseUrl)}
        >
          {t('updates.releasePage')}
        </button>
      )}
    </>
  )
}

export default function UpdateNotice({ state }: { state: UpdateState }): React.JSX.Element {
  const { i18n } = useTranslation()
  const [reading, setReading] = useState(false)
  const notes = state.notes ?? []
  const newest = notes[0]
  const excerpt = newest ? notesExcerpt(newest.markdown, 3) : null
  const skipped = notes.slice(1).map((n) => n.version)
  const released = formatDate(state.releaseDate, i18n.language)
  const title = releaseTitle(state)
  const problem = problemText(state)
  const heading =
    state.status === 'ready'
      ? t('updates.readyTitle', { version: state.latest })
      : state.status === 'downloading'
        ? t('updates.downloadingTitle', { version: state.latest, percent: percent(state) })
        : t('updates.availableTitle', { version: state.latest })
  return (
    <section className="update-notice" role="status" aria-label={t('updates.noticeLabel')}>
      <div className="update-notice-head">
        <div className="update-notice-title">
          <strong>{heading}</strong>
          {(title || released) && (
            <span className="update-notice-meta">
              {[title, released && t('updates.released', { date: released })]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => window.api.updates.dismiss()}
          title={t('updates.later')}
          aria-label={t('updates.later')}
        >
          ✕
        </button>
      </div>
      {state.status === 'downloading' && (
        <div className="update-notice-progress">
          <Progress value={state.progress ?? 0} />
          {!!state.total && (
            <span className="update-notice-meta">
              {t('updates.downloadedOf', {
                done: formatSize(state.transferred ?? 0),
                total: formatSize(state.total)
              })}
            </span>
          )}
        </div>
      )}
      {state.status === 'ready' && <p className="update-notice-help">{t('updates.readyHelp')}</p>}
      {problem && <p className="update-notice-problem">{problem}</p>}
      {excerpt && state.status !== 'ready' && (
        <div
          className="update-notice-notes legal-doc"
          lang={newest.language}
          dir={isLanguageCode(newest.language) ? languageInfo(newest.language).dir : 'ltr'}
        >
          <Notes markdown={excerpt.markdown} />
        </div>
      )}
      {skipped.length > 0 && state.status !== 'ready' && (
        <p className="update-notice-help">
          {t('updates.alsoIncludes', { versions: skipped.join(', ') })}
        </p>
      )}
      <div className="update-notice-actions">
        <UpdateActions state={state} onNotes={() => setReading(true)} />
        <button type="button" className="link-button" onClick={() => window.api.updates.dismiss()}>
          {t('updates.later')}
        </button>
      </div>
      {reading && <PatchNotesWindow notes={notes} onClose={() => setReading(false)} />}
    </section>
  )
}
