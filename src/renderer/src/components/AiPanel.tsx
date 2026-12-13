import { useState } from 'react'
import type { AnswerEngine, Engine, Settings, SettingsPatch } from '../../../preload/index.d'
import {
  isCloudProvider,
  PROVIDERS,
  providerReady,
  readyProviders
} from '../../../shared/providers'
import { LINKS } from '../constants'
import CloudProviders, { ProviderOrder } from './CloudProviders'
import { ExternalLink, Field, Section, Toggle } from './ui'
import { Trans } from 'react-i18next'
import { AiNotice } from './AiNotice'
import { t } from '../i18n'

// What the player agrees to before GameMate searches the web through Gemini.
function SearchConsent({
  onAgree,
  onCancel
}: {
  onAgree: () => void
  onCancel: () => void
}): React.JSX.Element {
  return (
    <div className="consent">
      <p>{t('aiPanel.ifYouTurnOnWeb')}</p>
      <ul className="privacy-list">
        <li>{t('aiPanel.forQuestionsAboutWhatS')}</li>
        <li>
          <Trans
            i18nKey="aiPanel.googleSearchesTheWeb"
            components={{
              terms: <ExternalLink href={LINKS.geminiTerms} />,
              privacy: <ExternalLink href={LINKS.googlePrivacy} />
            }}
          />
        </li>
        <li>{t('aiPanel.searchesCountTowardYourKey')}</li>
        <li>{t('aiPanel.youCanTurnWebSearch')}</li>
      </ul>
      <div className="button-row">
        <button type="button" className="primary" onClick={onAgree}>
          {t('aiPanel.turnOnWebSearch')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('aiPanel.cancel')}
        </button>
      </div>
    </div>
  )
}

// What the player agrees to before GameMate looks things up online.
function LookupsConsent({
  onAgree,
  onCancel
}: {
  onAgree: () => void
  onCancel: () => void
}): React.JSX.Element {
  return (
    <div className="consent">
      <p>{t('aiPanel.ifYouTurnOnOnline')}</p>
      <ul className="privacy-list">
        <li>{t('aiPanel.whenAQuestionIsAbout')}</li>
        <li>{t('aiPanel.gamemateDownloadsThePageAnd')}</li>
        <li>{t('aiPanel.officialPagesToo')}</li>
        <li>{t('aiPanel.youCanTurnLookupsOff')}</li>
      </ul>
      <div className="button-row">
        <button type="button" className="primary" onClick={onAgree}>
          {t('aiPanel.turnOnLookups')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('aiPanel.cancel')}
        </button>
      </div>
    </div>
  )
}

function AiPanel({
  settings,
  update,
  localName
}: {
  settings: Settings
  update: (patch: SettingsPatch) => void
  // The model "On this PC" stands for: built-in or Ollama.
  localName: string
}): React.JSX.Element {
  const [askLookups, setAskLookups] = useState(false)
  const [cleared, setCleared] = useState(false)
  const [askSearch, setAskSearch] = useState(false)
  // Google's web search goes through Gemini, so it needs Gemini set up, whichever AI answers.
  const searchPossible = providerReady(settings, 'gemini')
  const online = readyProviders(settings)
  const companionAi = settings.commentaryEngine
  const companionBlind =
    isCloudProvider(companionAi) && !settings.providers[companionAi].capabilities.vision

  const engineSelect = <T extends AnswerEngine>(
    value: T,
    onChange: (engine: T) => void,
    label: string,
    withAuto = false
  ): React.JSX.Element => (
    <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value as T)}>
      {withAuto && (
        <option value="auto" disabled={!online.length}>
          {online.length ? t('aiPanel.autoDecidePerQuestion') : t('aiPanel.autoAddAKeyFirst')}
        </option>
      )}
      <option value="local">{t('aiPanel.onThisPc', { name: localName })}</option>
      {settings.providerOrder.map((id) => {
        const provider = PROVIDERS[id].name
        const ready = providerReady(settings, id)
        return (
          <option key={id} value={id} disabled={!ready}>
            {ready ? provider : t('cloud.setUpFirst', { provider })}
          </option>
        )
      })}
    </select>
  )

  return (
    <>
      <Section title={t('aiPanel.whichAiAnswers')} description={t('cloud.everythingRunsOnThisPc')}>
        <AiNotice />
        <Field
          label={t('aiPanel.yourQuestions')}
          help={
            settings.answersEngine === 'auto'
              ? t('cloud.autoHelp', { provider: online[0] ? PROVIDERS[online[0]].name : '' })
              : t('aiPanel.chatAndTheInGame')
          }
        >
          {engineSelect(
            settings.answersEngine,
            (answersEngine) => update({ answersEngine }),
            t('aiPanel.aiForQuestions'),
            true
          )}
        </Field>
        <Field
          label={t('aiPanel.companion')}
          help={companionBlind ? t('cloud.companionCantSee') : t('cloud.companionHelp')}
        >
          {engineSelect<Engine>(
            settings.commentaryEngine,
            (commentaryEngine) => update({ commentaryEngine }),
            t('aiPanel.aiForTheCompanion')
          )}
        </Field>
        <ProviderOrder settings={settings} update={update} localName={localName} />
      </Section>

      <CloudProviders settings={settings} update={update} />

      <Section title={t('aiPanel.answers')}>
        <Field
          label={t('aiPanel.detailedAnswers')}
          help={
            settings.detailedAnswers
              ? t('aiPanel.answersExplainTheDetailsSteps')
              : t('aiPanel.answersGetStraightToThe')
          }
        >
          <Toggle
            label={t('aiPanel.detailedAnswers')}
            checked={settings.detailedAnswers}
            onChange={(detailedAnswers) => update({ detailedAnswers })}
          />
        </Field>
      </Section>

      <Section title={t('aiPanel.lookThingsUp')}>
        <Field label={t('aiPanel.lookThingsUpOnline')} help={t('aiPanel.letsTheAiReadYour')}>
          <Toggle
            label={t('aiPanel.lookThingsUpOnline')}
            checked={settings.webLookup}
            // Turning lookups on is a consent: explain it first. Turning them off is immediate.
            onChange={(webLookup) => (webLookup ? setAskLookups(true) : update({ webLookup }))}
          />
        </Field>
        {askLookups && !settings.webLookup && (
          <LookupsConsent
            onAgree={() => {
              update({ webLookup: true })
              setAskLookups(false)
            }}
            onCancel={() => setAskLookups(false)}
          />
        )}
        <Field label={t('aiPanel.officialNews')} help={t('aiPanel.officialNewsHelp')}>
          <Toggle
            label={t('aiPanel.officialNews')}
            checked={settings.webLookup && settings.officialLookups}
            disabled={!settings.webLookup}
            onChange={(officialLookups) => update({ officialLookups })}
          />
        </Field>
        <Field label={t('aiPanel.savedPatchNotes')} help={t('aiPanel.savedPatchNotesHelp')}>
          <button
            type="button"
            disabled={cleared}
            onClick={() => {
              void window.api.clearOfficialCache().then(() => setCleared(true))
            }}
          >
            {cleared ? t('aiPanel.patchNotesCleared') : t('aiPanel.clearPatchNotes')}
          </button>
        </Field>
        <Field
          label={t('aiPanel.searchTheWeb')}
          help={
            searchPossible ? t('aiPanel.letsTheAiSearchThe') : t('aiPanel.searchesTheWebWithGoogle')
          }
        >
          <Toggle
            label={t('aiPanel.searchTheWeb')}
            checked={settings.webSearch}
            disabled={!searchPossible}
            onChange={(webSearch) => (webSearch ? setAskSearch(true) : update({ webSearch }))}
          />
        </Field>
        <Field label={t('aiPanel.keylessSearch')} help={t('aiPanel.keylessSearchHelp')}>
          <Toggle
            label={t('aiPanel.keylessSearch')}
            checked={settings.webLookup && settings.keylessSearch}
            disabled={!settings.webLookup}
            onChange={(keylessSearch) => update({ keylessSearch })}
          />
        </Field>
        {askSearch && !settings.webSearch && searchPossible && (
          <SearchConsent
            onAgree={() => {
              update({ webSearch: true })
              setAskSearch(false)
            }}
            onCancel={() => setAskSearch(false)}
          />
        )}
      </Section>
    </>
  )
}

export default AiPanel
