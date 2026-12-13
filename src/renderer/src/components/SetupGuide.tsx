// The ? beside each AI's setup: a short guide with the steps, the cost and a tip.
import { useEffect, useRef, useState } from 'react'
import { Trans } from 'react-i18next'
import type { CloudProvider } from '../../../preload/index.d'
import { CLOUD_PROVIDERS, PROVIDERS } from '../../../shared/providers'
import { ABOUT } from '../cloudProviders'
import { LINKS } from '../constants'
import { t } from '../i18n'
import { ExternalLink } from './ui'

export type GuideId = CloudProvider | 'local' | 'commentary' | 'killfeed' | 'ollama'

// The texts of each guide's steps (guides.steps), in order.
const GUIDE_STEPS: Record<GuideId, string[]> = {
  gemini: ['agree', 'key', 'paste', 'choose'],
  openai: ['agree', 'key', 'creditNeeded', 'paste', 'choose'],
  openrouter: ['agree', 'key', 'creditOptional', 'paste', 'choose'],
  local: ['pickLocal', 'downloadLocal', 'useLocal'],
  commentary: ['downloadHelper', 'writeWith', 'commentaryMode'],
  killfeed: ['downloadHelper', 'commentaryMode', 'justPlay'],
  ollama: ['installOllama', 'ollamaModel', 'useOllama']
}

// What the buttons and switches a guide names are called, from their own texts.
const controls = (): Record<string, string> => ({
  setUp: t('modelsPanel.setUp'),
  save: t('aiPanel.save'),
  download: t('modelsPanel.download'),
  use: t('modelsPanel.use'),
  inUse: t('modelsPanel.inUse'),
  writeWith: t('modelsPanel.useCommentaryModel'),
  commentary: t('companion.modes.commentary.label'),
  useOllama: t('modelsPanel.useMyOllamaModels'),
  saveMemory: t('modelsPanel.saveGraphicsMemory')
})

export function SetupGuide({
  id,
  name,
  onClose
}: {
  id: GuideId
  name: string
  onClose: () => void
}): React.JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const cloud = CLOUD_PROVIDERS.find((p) => p === id)
  const provider = cloud ? PROVIDERS[cloud].name : ''
  const values = {
    ...controls(),
    provider,
    turnOn: t('cloud.turnOn', { provider }),
    site: cloud ? ABOUT[cloud].keySite : 'ollama.com'
  }
  const link = cloud ? ABOUT[cloud].keyLink : LINKS.ollama
  const title = t('guides.open', { name })
  return (
    <div className="modal-backdrop">
      <div className="modal setup-guide" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <p className="modal-lead">{t(`guides.what.${id}`)}</p>
        <ol>
          {GUIDE_STEPS[id].map((step) => (
            <li key={step}>
              <Trans
                i18nKey={['guides.steps', step].join('.')}
                values={values}
                components={{ page: <ExternalLink href={link} /> }}
              />
              {step === 'paste' && ` ${t(`cloud.modelHelp.${id}`)}`}
            </li>
          ))}
        </ol>
        <dl>
          <dt>{t('guides.costTitle')}</dt>
          <dd>{t(`guides.cost.${id}`)}</dd>
          <dt>{t('guides.tipTitle')}</dt>
          <dd>{t(`guides.tip.${id}`, values)}</dd>
        </dl>
        <div className="button-row modal-actions">
          <button type="button" className="primary" onClick={onClose} autoFocus>
            {t('legalReader.close')}
          </button>
        </div>
      </div>
    </div>
  )
}

export function GuideButton({ id, name }: { id: GuideId; name: string }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const label = t('guides.open', { name })
  const close = (): void => {
    setOpen(false)
    // The keyboard goes on from where the guide was opened.
    button.current?.focus()
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        className="guide-button"
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
      >
        ?
      </button>
      {open && <SetupGuide id={id} name={name} onClose={close} />}
    </>
  )
}
