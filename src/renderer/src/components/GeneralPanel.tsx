import { useState } from 'react'
import { PatchNotesWindow } from './PatchNotesWindow'
import { allPatchNotes, type PatchNotes } from '../patchNotes'
import { useTranslation } from 'react-i18next'
import type { AppInfo, Settings, UpdateState } from '../../../preload/index.d'
import { formatDate, updateStatusText, useUpdateState } from '../updates'
import { UpdateActions } from './UpdateNotice'
import { DEFAULT_SHORTCUT, DEFAULT_VOICE_SHORTCUT } from '../../../shared/shortcuts'
import { LANGUAGES, languageInfo, type LanguageCode } from '../../../shared/languages'
import { VOICE_NAMES, cantSpeakHint } from '../voice/voiceHint'
import ShortcutField from './ShortcutField'
import { Field, Section, Toggle } from './ui'
import { t } from '../i18n'

// About GameMate: the installed and newest version, when GameMate last checked, the buttons to
// check, download and install, the release notes, and the automatic update settings.
function AboutGamemate({
  settings,
  update
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
}): React.JSX.Element {
  const state = useUpdateState()
  return state ? <AboutView state={state} settings={settings} update={update} /> : <></>
}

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
  const dev = state.status === 'dev'
  const busy = state.status === 'checking' || state.status === 'downloading'
  const checked = formatDate(state.checkedAt, i18n.language, true)
  const latest = state.latest
    ? state.latest
    : state.status === 'none'
      ? t('updates.latestIsInstalled', { version: state.version })
      : t('updates.notCheckedYet')
  return (
    <Section title={t('updates.about')} description={`GameMate ${state.version}`}>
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
            <button type="button" disabled={busy || dev} onClick={() => window.api.updates.check()}>
              {t('updates.checkForUpdates')}
            </button>
          )}
        </div>
      </Field>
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
      <Field label={t('generalPanel.whatsNew')} help={t('generalPanel.whatsNewHelp')}>
        <button type="button" onClick={() => setNotes(allPatchNotes(settings.language || 'en'))}>
          {t('generalPanel.showWhatsNew')}
        </button>
      </Field>
      {notes && <PatchNotesWindow notes={notes} onClose={() => setNotes(null)} />}
    </Section>
  )
}

function GeneralPanel({
  settings,
  update,
  appInfo
}: {
  settings: Settings
  update: (patch: Partial<Settings>) => void
  appInfo: AppInfo | null
}): React.JSX.Element {
  const language = settings.language || 'en'
  // The chosen voice can't read this language aloud: say which one can (Settings → Voice).
  const cantSpeak = cantSpeakHint(language, settings.voiceEngine)
  const voiceHint = cantSpeak?.other ? { other: cantSpeak.other } : null
  return (
    <>
      <Section title={t('generalPanel.language')}>
        <Field label={t('generalPanel.language')} help={t('generalPanel.languageHelp')}>
          <select
            value={language}
            aria-label={t('generalPanel.language')}
            onChange={(e) => update({ language: e.target.value as LanguageCode })}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} lang={l.code}>
                {l.nativeName}
              </option>
            ))}
          </select>
        </Field>
        {voiceHint && (
          <p className="field-help">
            {t('generalPanel.voiceCantSpeak', {
              voice: VOICE_NAMES[settings.voiceEngine],
              language: languageInfo(language).sentenceName,
              other: VOICE_NAMES[voiceHint.other]
            })}
          </p>
        )}
      </Section>
      <Section title={t('generalPanel.inGameWindow')}>
        <Field
          label={t('generalPanel.shortcut')}
          help={
            appInfo?.shortcutRegistered === false
              ? t('generalPanel.anotherAppIsUsingThis')
              : t('generalPanel.opensASmallWindowOver')
          }
        >
          <ShortcutField
            value={settings.shortcut}
            fallback={DEFAULT_SHORTCUT}
            other={settings.voiceShortcut}
            onChange={(shortcut) => update({ shortcut })}
          />
        </Field>
        <Field
          label={t('generalPanel.voiceShortcut')}
          help={
            appInfo?.voiceShortcutRegistered === false
              ? t('generalPanel.anotherAppIsUsingThis2')
              : t('generalPanel.opensTheInGameWindow')
          }
        >
          <ShortcutField
            value={settings.voiceShortcut}
            fallback={DEFAULT_VOICE_SHORTCUT}
            other={settings.shortcut}
            onChange={(voiceShortcut) => update({ voiceShortcut })}
          />
        </Field>
        <Field
          label={t('generalPanel.sendAScreenshotWithQuestions')}
          help={t('generalPanel.letsGamemateSeeWhatYou')}
        >
          <Toggle
            label={t('generalPanel.sendAScreenshotWithQuestions')}
            checked={settings.overlayScreenshot}
            onChange={(overlayScreenshot) => update({ overlayScreenshot })}
          />
        </Field>
        <Field label={t('generalPanel.chatScreenshot')} help={t('generalPanel.chatScreenshotHelp')}>
          <Toggle
            label={t('generalPanel.chatScreenshot')}
            checked={settings.chatScreenshot}
            onChange={(chatScreenshot) => update({ chatScreenshot })}
          />
        </Field>
      </Section>

      <Section
        title={t('generalPanel.whenYouCloseTheWindow')}
        description={t('generalPanel.whenGamemateQuitsItFrees')}
      >
        <Field
          label={t('generalPanel.keepRunningInTheTray')}
          help={
            settings.closeToTray
              ? t('generalPanel.keepsTheInGameShortcuts')
              : t('generalPanel.closingTheWindowQuitsGamemate')
          }
        >
          <Toggle
            label={t('generalPanel.keepRunningInTheTray')}
            checked={settings.closeToTray}
            onChange={(closeToTray) => update({ closeToTray })}
          />
        </Field>
      </Section>

      <AboutGamemate settings={settings} update={update} />
    </>
  )
}

export default GeneralPanel
