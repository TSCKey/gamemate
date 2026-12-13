import { useState } from 'react'
import type {
  CloudModel,
  CloudProvider,
  LocalModelStatus,
  ModelInfo,
  Settings,
  SettingsPatch
} from '../../../preload/index.d'
import {
  CLOUD_PROVIDERS,
  isCloudProvider,
  PROVIDERS,
  providerReady,
  readyProviders
} from '../../../shared/providers'
import { Dropdown, MenuItem, MenuLabel, MenuSeparator } from './Menu'
import { t } from '../i18n'

// Gemini variants that can't chat (image, speech, embeddings…) aren't worth listing here.
const NOT_CHAT = /image|tts|live|audio|embed|native|learnlm|robotics|computer-use/
const MAX_CHOICES = 6

// The models worth offering in the small menu. OpenRouter has hundreds: those are for Settings.
function choicesFor(id: CloudProvider, chosen: CloudModel, models: CloudModel[]): CloudModel[] {
  const others =
    id === 'openrouter' ? [] : models.filter((m) => m.id !== chosen.id && !NOT_CHAT.test(m.id))
  return [chosen, ...others].slice(0, MAX_CHOICES)
}

// Small picker under the question box: Auto, a model on this PC (built-in or Ollama), or one of
// the online AIs the player set up.
function ModelMenu({
  settings,
  update,
  models,
  localModels,
  onOpenSettings
}: {
  settings: Settings
  update: (patch: SettingsPatch) => void
  // Ollama's models, if Ollama is running.
  models: ModelInfo[]
  localModels: LocalModelStatus[]
  onOpenSettings: (tab: 'models' | 'ai') => void
}): React.JSX.Element {
  // Loaded when the menu opens, so nobody is asked for the list on every start.
  const [cloudModels, setCloudModels] = useState<Partial<Record<CloudProvider, CloudModel[]>>>({})
  const online = readyProviders(settings)

  const loadCloudModels = async (): Promise<void> => {
    const listed = online.filter((id) => id !== 'openrouter')
    const lists = await Promise.all(
      listed.map((id) => window.api.providers.models(id).catch((): CloudModel[] => []))
    )
    setCloudModels(Object.fromEntries(listed.map((id, i) => [id, lists[i]])))
  }

  const engine = settings.answersEngine
  const installed = localModels.filter((m) => m.installed)
  const builtinName =
    localModels.find((m) => m.id === settings.builtinModel)?.name ?? t('modelMenu.builtInAi')

  const label =
    engine === 'auto'
      ? t('modelMenu.auto')
      : isCloudProvider(engine)
        ? `☁ ${settings.providers[engine].model || PROVIDERS[engine].name}`
        : settings.localBackend === 'builtin'
          ? builtinName
          : settings.model || t('modelMenu.chooseAModel')

  return (
    <Dropdown
      label={<span className="model-trigger-text">{label}</span>}
      menuLabel={t('modelMenu.whichAiAnswers')}
      title={t('modelMenu.whichAiAnswersYourQuestions')}
      triggerClassName="model-trigger"
      align="end"
      direction="up"
      onOpen={loadCloudModels}
    >
      <>
        <MenuItem
          title={t('modelMenu.auto')}
          description={
            online.length ? t('modelMenu.picksForEachQuestion') : t('modelMenu.picksSetUpFirst')
          }
          checked={engine === 'auto'}
          disabled={!online.length}
          onSelect={() => update({ answersEngine: 'auto' })}
        />
        <MenuSeparator />
        <MenuLabel>{t('modelMenu.onThisPc')}</MenuLabel>
        {installed.map((m) => (
          <MenuItem
            key={m.id}
            title={m.name}
            description={t('modelMenu.canSeeScreenshots', { label: m.label })}
            checked={
              engine === 'local' &&
              settings.localBackend === 'builtin' &&
              settings.builtinModel === m.id
            }
            onSelect={() =>
              update({ answersEngine: 'local', localBackend: 'builtin', builtinModel: m.id })
            }
          />
        ))}
        {installed.length === 0 && (
          <MenuItem
            title={t('modelMenu.downloadAModel')}
            description={t('modelMenu.runsOnYourGraphicsCard')}
            onSelect={() => onOpenSettings('models')}
          />
        )}
        {models.length > 0 && (
          <>
            <MenuLabel>Ollama</MenuLabel>
            {models.map((m) => (
              <MenuItem
                key={m.name}
                title={m.name}
                description={m.vision ? t('modelMenu.canSeeScreenshots2') : t('modelMenu.textOnly')}
                checked={
                  engine === 'local' &&
                  settings.localBackend === 'ollama' &&
                  settings.model === m.name
                }
                onSelect={() =>
                  update({ answersEngine: 'local', localBackend: 'ollama', model: m.name })
                }
              />
            ))}
          </>
        )}
        <MenuSeparator />
        {online.map((id) => (
          <div key={id} role="group" aria-label={PROVIDERS[id].name}>
            <MenuLabel>{t('modelMenu.cloud', { provider: PROVIDERS[id].name })}</MenuLabel>
            {choicesFor(
              id,
              {
                id: settings.providers[id].model,
                capabilities: settings.providers[id].capabilities
              },
              cloudModels[id] ?? []
            ).map((m) => (
              <MenuItem
                key={m.id}
                title={m.id}
                description={m.capabilities.vision ? undefined : t('modelMenu.textOnly')}
                checked={engine === id && settings.providers[id].model === m.id}
                onSelect={() =>
                  update({
                    answersEngine: id,
                    providers: { [id]: { model: m.id, capabilities: m.capabilities } }
                  })
                }
              />
            ))}
          </div>
        ))}
        {CLOUD_PROVIDERS.some((id) => !providerReady(settings, id)) && (
          <MenuItem
            title={t('modelMenu.setUpOnline')}
            description={t('modelMenu.smarterAnswersWithYourOwn')}
            onSelect={() => onOpenSettings('ai')}
          />
        )}
        <MenuSeparator />
        <MenuItem title={t('modelMenu.manageModels')} onSelect={() => onOpenSettings('models')} />
      </>
    </Dropdown>
  )
}

export default ModelMenu
