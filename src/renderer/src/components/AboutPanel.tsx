// Settings → About GameMate: the installed and newest version, when GameMate last checked, the
// buttons to check, download and install, the release notes, and the automatic update settings.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Settings, UpdateState } from '../../../preload/index.d'
import { PatchNotesWindow } from './PatchNotesWindow'
import { allPatchNotes, type PatchNotes } from '../patchNotes'
import { formatDate, updateStatusText, useUpdateState } from '../updates'
import { UpdateActions } from './UpdateNotice'
import { Field, Section, Toggle } from './ui'
import { t } from '../i18n'

export function AboutView({
  state,
  settings,
  update
}: {
  state: UpdateState
  settings: Settings
  update: (patch: Partial<Settings>) => void
}): React.JSX.Element {
  const { i18n } = useTranslation()
  const [notes, setNotes] = useState<(PatchNotes & { language?: string })[] | null>(null)
  // Running from source or installed from the Microsoft Store: GameMate doesn't update itself.
  const dev = state.status === 'dev' || state.status === 'store'
  const busy = state.status === 'checking' || state.status === 'downloading'
  const checked = formatDate(state.checkedAt, i18n.language, true)
  const latest = state.latest
    ? state.latest
    : state.status === 'none'
      ? t('updates.latestIsInstalled', { version: state.version })
      : t('updates.notCheckedYet')
  return (
    <>
      <Section title={t('updates.updates')} description={`GameMate ${state.version}`}>
        <Field label={t('updates.installedVersion')}>
          <span className="field-value">{state.version}</span>
        </Field>
        {!dev && (
          <>
            <Field
              label={t('updates.latestVersion')}
              help={state.releaseDate && formatDate(state.releaseDate, i18n.language)}
            >
              <span className="field-value">{latest}</span>
            </Field>
            <Field label={t('updates.lastChecked')}>
              <span className="field-value">{checked || t('updates.never')}</span>
            </Field>
          </>
        )}
        <Field label={t('generalPanel.status')} help={updateStatusText(state)}>
          <div className="field-buttons">
            {(state.status === 'available' ||
              state.status === 'downloading' ||
              state.status === 'ready') && (
              <UpdateActions state={state} onNotes={() => state.notes && setNotes(state.notes)} />
            )}
            {state.status !== 'ready' && state.status !== 'downloading' && (
              <button
                type="button"
                disabled={busy || dev}
                onClick={() => window.api.updates.check()}
              >
                {t('updates.checkForUpdates')}
              </button>
            )}
          </div>
        </Field>
        <Field label={t('generalPanel.whatsNew')} help={t('generalPanel.whatsNewHelp')}>
          <button type="button" onClick={() => setNotes(allPatchNotes(settings.language || 'en'))}>
            {t('generalPanel.showWhatsNew')}
          </button>
        </Field>
      </Section>
      {state.status !== 'store' && (
        <Section title={t('updates.automatic')}>
          <Field
            label={t('generalPanel.checkForUpdatesAutomatically')}
            help={t('updates.checkAutomaticallyHelp')}
          >
            <Toggle
              label={t('generalPanel.checkForUpdatesAutomatically')}
              checked={settings.autoUpdate}
              onChange={(autoUpdate) => update({ autoUpdate })}
            />
          </Field>
          <Field
            label={t('updates.downloadAutomatically')}
            help={t('updates.downloadAutomaticallyHelp')}
          >
            <Toggle
              label={t('updates.downloadAutomatically')}
              checked={settings.autoDownloadUpdates}
              onChange={(autoDownloadUpdates) => update({ autoDownloadUpdates })}
            />
          </Field>
        </Section>
      )}
      {notes && <PatchNotesWindow notes={notes} onClose={() => setNotes(null)} />}
    </>
  )
}

function AboutPanel({
  settings,
  update
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
}): React.JSX.Element {
  const state = useUpdateState()
  return state ? <AboutView state={state} settings={settings} update={update} /> : <></>
}

export default AboutPanel
