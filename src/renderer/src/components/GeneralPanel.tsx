import type { AppInfo, Settings } from '../../../preload/index.d'
import { DEFAULT_SHORTCUT, DEFAULT_VOICE_SHORTCUT } from '../../../shared/shortcuts'
import { LANGUAGES, languageInfo, type LanguageCode } from '../../../shared/languages'
import { VOICE_NAMES, cantSpeakHint } from '../voice/voiceHint'
import { aloudProblem } from '../voice/aloudProblem'
import { useSpeechModels } from '../hooks/useSpeechModels'
import ShortcutField from './ShortcutField'
import { Field, Section, Toggle } from './ui'
import { t } from '../i18n'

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
  const speechModels = useSpeechModels()
  const cantHear = settings.answersAloudOnly ? aloudProblem(settings, speechModels) : null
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
        <Field
          label={t('generalPanel.answersAloudOnly')}
          help={
            <>
              {t('generalPanel.answersAloudOnlyHelp')}
              {cantHear && <span className="error-text"> {cantHear}</span>}
            </>
          }
        >
          <Toggle
            label={t('generalPanel.answersAloudOnly')}
            checked={settings.answersAloudOnly}
            onChange={(answersAloudOnly) => update({ answersAloudOnly })}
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
    </>
  )
}

export default GeneralPanel
