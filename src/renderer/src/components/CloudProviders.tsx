// Settings → AI & online: the online AIs, one card each. Every one of them is off until the
// player has read what it means and agreed, and works only with their own key.
import { useEffect, useState } from 'react'
import { Trans } from 'react-i18next'
import type { CloudModel, CloudProvider, Settings, SettingsPatch } from '../../../preload/index.d'
import { PROVIDERS, readyProviders } from '../../../shared/providers'
import { ABOUT, pickDefaultModel } from '../cloudProviders'
import { errorMessage } from '../hooks/useSettings'
import { t } from '../i18n'
import { GuideButton } from './SetupGuide'
import { ExternalLink, Field, Section, Toggle } from './ui'

type Update = (patch: SettingsPatch) => void

// What the player agrees to before anything is sent to a provider.
function ProviderConsent({
  id,
  onAgree,
  onCancel
}: {
  id: CloudProvider
  onAgree: () => void
  onCancel: () => void
}): React.JSX.Element {
  const [checked, setChecked] = useState(false)
  const { title, company, terms, privacy, handles } = ABOUT[id]
  const provider = PROVIDERS[id].name
  return (
    <div className="consent">
      <p>{t('cloud.intro', { provider: title })}</p>
      <ul className="privacy-list">
        <li>{t('cloud.sent', { provider, company })}</li>
        <li>{t('cloud.stepsIn', { provider })}</li>
        <li>
          <Trans
            i18nKey={handles}
            components={{
              terms: <ExternalLink href={terms} />,
              privacy: <ExternalLink href={privacy} />
            }}
          />
        </li>
        {id !== 'gemini' && <li>{t('cloud.cost', { provider })}</li>}
        <li>{t(`cloud.age.${id}`)}</li>
        <li>{t('cloud.canTurnOff', { provider })}</li>
      </ul>
      <label className="check">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        {t(`cloud.agree.${id}`)}
      </label>
      <div className="button-row">
        <button type="button" className="primary" disabled={!checked} onClick={onAgree}>
          {t('cloud.turnOn', { provider })}
        </button>
        <button type="button" onClick={onCancel}>
          {t('aiPanel.cancel')}
        </button>
      </div>
    </div>
  )
}

function ProviderSection({
  id,
  settings,
  update
}: {
  id: CloudProvider
  settings: Settings
  update: Update
}): React.JSX.Element {
  const { title, company, keySite, keyLink } = ABOUT[id]
  const provider = PROVIDERS[id].name
  const { consent, enabled, model } = settings.providers[id]
  const [asking, setAsking] = useState(false)
  // null until the main process has said.
  const [hasKey, setHasKey] = useState<boolean | null>(null)
  const [models, setModels] = useState<CloudModel[]>([])
  const [keyInput, setKeyInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!consent) return
    window.api.providers.status(id).then(({ hasKey }) => {
      setHasKey(hasKey)
      if (hasKey) {
        window.api.providers.models(id).then(setModels, (e) => setError(errorMessage(e)))
      }
    })
  }, [consent, id])

  const choose = (choice: CloudModel): void =>
    update({ providers: { [id]: { model: choice.id, capabilities: choice.capabilities } } })

  const saveKey = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const list = await window.api.providers.setKey(id, keyInput)
      setHasKey(true)
      setModels(list)
      setKeyInput('')
      const first = list.some((m) => m.id === model) ? null : pickDefaultModel(id, list)
      if (first) choose(first)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  // Both also give the AI's jobs back to the one on this PC (in the main process).
  const removeKey = async (): Promise<void> => {
    await window.api.providers.clearKey(id)
    setHasKey(false)
    setModels([])
    setError(null)
  }
  const turnOff = (): void => {
    update({ providers: { [id]: { consent: false } } })
    setHasKey(null)
    setModels([])
    setError(null)
  }

  const guide = <GuideButton id={id} name={title} />
  if (!consent) {
    return (
      <Section title={title} description={t(`cloud.about.${id}`)} guide={guide}>
        {asking ? (
          <ProviderConsent
            id={id}
            onAgree={() => {
              update({ providers: { [id]: { consent: true } } })
              setAsking(false)
            }}
            onCancel={() => setAsking(false)}
          />
        ) : (
          <button
            type="button"
            aria-label={t('cloud.setUp', { provider })}
            onClick={() => setAsking(true)}
          >
            {t('modelsPanel.setUp')}
          </button>
        )}
      </Section>
    )
  }

  const known = models.some((m) => m.id === model)
  return (
    <Section title={title} description={t(`cloud.about.${id}`)} guide={guide}>
      {hasKey === false && (
        <Field
          label={t('aiPanel.apiKey')}
          help={
            <Trans
              i18nKey="cloud.getKey"
              values={{ site: keySite, company }}
              components={{ page: <ExternalLink href={keyLink} /> }}
            />
          }
        >
          <form
            className="key-form"
            onSubmit={(e) => {
              e.preventDefault()
              saveKey()
            }}
          >
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder={t('aiPanel.pasteYourKey')}
              aria-label={t('cloud.keyOf', { provider })}
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="primary" disabled={busy || !keyInput.trim()}>
              {busy ? t('aiPanel.checking') : t('aiPanel.save')}
            </button>
          </form>
        </Field>
      )}
      {hasKey && (
        <>
          <Field label={t('aiPanel.model')} help={t(`cloud.modelHelp.${id}`)}>
            <select
              className="model-select"
              value={model}
              aria-label={t('cloud.modelOf', { provider })}
              onChange={(e) => {
                const choice = models.find((m) => m.id === e.target.value)
                if (choice) choose(choice)
              }}
            >
              {!known && <option value={model}>{model || t('aiPanel.choose')}</option>}
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.capabilities.vision ? m.id : `${m.id} · ${t('modelMenu.textOnly')}`}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('cloud.use', { provider })} help={t('cloud.useHelp', { provider })}>
            <Toggle
              label={t('cloud.use', { provider })}
              checked={enabled}
              onChange={(on) => update({ providers: { [id]: { enabled: on } } })}
            />
          </Field>
          <Field label={t('aiPanel.apiKey')} help={t('aiPanel.savedOnThisPcEncrypted')}>
            <button type="button" onClick={removeKey}>
              {t('aiPanel.removeKey')}
            </button>
          </Field>
        </>
      )}
      {error && <p className="error-text">{error}</p>}
      <Field label={t('cloud.turnOff', { provider })} help={t('cloud.turnOffHelp')}>
        <button type="button" className="danger" onClick={turnOff}>
          {t('aiPanel.turnOff')}
        </button>
      </Field>
    </Section>
  )
}

// The order the online AIs are asked in, shown once there is an order to choose. The AI on this
// PC always comes last.
export function ProviderOrder({
  settings,
  update,
  localName
}: {
  settings: Settings
  update: Update
  localName: string
}): React.JSX.Element | null {
  const ready = readyProviders(settings)
  if (ready.length < 2) return null
  // Moves one past the next one shown, leaving the ones that aren't set up where they are.
  const move = (id: CloudProvider, by: -1 | 1): void => {
    const other = ready[ready.indexOf(id) + by]
    update({
      providerOrder: settings.providerOrder.map((p) => (p === id ? other : p === other ? id : p))
    })
  }
  return (
    <Field label={t('cloud.order')} help={t('cloud.orderHelp')}>
      <ol className="provider-order">
        {ready.map((id, i) => (
          <li key={id}>
            <span>
              {i + 1}. {ABOUT[id].title}
            </span>
            <button
              type="button"
              className="icon-button"
              disabled={i === 0}
              aria-label={t('cloud.moveUp', { provider: PROVIDERS[id].name })}
              title={t('cloud.moveUp', { provider: PROVIDERS[id].name })}
              onClick={() => move(id, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="icon-button"
              disabled={i === ready.length - 1}
              aria-label={t('cloud.moveDown', { provider: PROVIDERS[id].name })}
              title={t('cloud.moveDown', { provider: PROVIDERS[id].name })}
              onClick={() => move(id, 1)}
            >
              ↓
            </button>
          </li>
        ))}
        <li>
          <span>
            {ready.length + 1}. {t('aiPanel.onThisPc', { name: localName })}
          </span>
        </li>
      </ol>
    </Field>
  )
}

function CloudProviders({
  settings,
  update
}: {
  settings: Settings
  update: Update
}): React.JSX.Element {
  return (
    <>
      <ProviderSection id="gemini" settings={settings} update={update} />
      <ProviderSection id="openai" settings={settings} update={update} />
      <ProviderSection id="openrouter" settings={settings} update={update} />
    </>
  )
}

export default CloudProviders
