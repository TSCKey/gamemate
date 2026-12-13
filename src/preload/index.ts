import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  Api,
  CompanionState,
  LocalModelStatus,
  Settings,
  SayRequest,
  ScreenStart,
  Box,
  SpeechModelStatus,
  UpdateState
} from './index.d'

// Subscribe to a main-process event without handing the renderer the raw IPC event.
function listen<T extends unknown[]>(channel: string, callback: (...args: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, ...args: unknown[]): void => callback(...(args as T))
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

let lastRequest = 0

// Only these narrow functions reach the renderer; ipcRenderer itself is never exposed.
const api: Api = {
  listModels: () => ipcRenderer.invoke('ollama:list-models'),
  ask: async (messages, onText) => {
    const id = ++lastRequest
    const stop = onText
      ? listen<[number, string]>('assistant:text', (requestId, text) => {
          if (requestId === id) onText(text)
        })
      : () => {}
    try {
      return await ipcRenderer.invoke('assistant:ask', messages, id, !!onText)
    } finally {
      stop()
    }
  },
  // Stops the question this window asked last, if it is still being answered.
  stopAsking: () => ipcRenderer.invoke('assistant:stop', lastRequest),
  listCaptureSources: () => ipcRenderer.invoke('capture:list-sources'),
  captureScreenshot: (sourceId) => ipcRenderer.invoke('capture:screenshot', sourceId),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  onSettingsChanged: (callback) => listen<[Settings]>('settings:changed', callback),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  systemLanguage: () => ipcRenderer.invoke('app:system-language'),
  companion: {
    getState: () => ipcRenderer.invoke('companion:get-state'),
    setPaused: (paused) => ipcRenderer.invoke('companion:set-paused', paused),
    clearEvents: () => ipcRenderer.invoke('companion:clear-events'),
    onState: (callback) => listen<[CompanionState]>('companion:state', callback)
  },
  providers: {
    status: (id) => ipcRenderer.invoke('providers:status', id),
    setKey: (id, key) => ipcRenderer.invoke('providers:set-key', id, key),
    clearKey: (id) => ipcRenderer.invoke('providers:clear-key', id),
    models: (id) => ipcRenderer.invoke('providers:models', id)
  },
  openSource: (url) => ipcRenderer.invoke('app:open-source', url),
  reportAnswer: (report) => ipcRenderer.invoke('app:report-answer', report),
  deleteData: () => ipcRenderer.invoke('app:delete-data'),
  clearOfficialCache: () => ipcRenderer.invoke('official:clear-cache'),
  openLogs: () => ipcRenderer.invoke('app:open-logs'),
  openLicenses: () => ipcRenderer.invoke('app:open-licenses'),
  quit: () => ipcRenderer.invoke('app:quit'),
  pauseShortcuts: (paused) => ipcRenderer.invoke('shortcuts:pause', paused),
  legal: {
    accept: (ageConfirmed) => ipcRenderer.invoke('legal:accept', ageConfirmed),
    withdraw: () => ipcRenderer.invoke('legal:withdraw')
  },
  features: {
    apply: (choices) => ipcRenderer.invoke('features:apply', choices)
  },
  updates: {
    state: () => ipcRenderer.invoke('updates:state'),
    check: () => ipcRenderer.invoke('updates:check'),
    download: () => ipcRenderer.invoke('updates:download'),
    cancel: () => ipcRenderer.invoke('updates:cancel'),
    dismiss: () => ipcRenderer.invoke('updates:dismiss'),
    install: () => ipcRenderer.invoke('updates:install'),
    onState: (callback) => listen<[UpdateState]>('updates:state', callback)
  },
  games: {
    state: () => ipcRenderer.invoke('games:state'),
    scan: () => ipcRenderer.invoke('games:scan'),
    runningApps: () => ipcRenderer.invoke('games:running-apps'),
    add: (exe, name) => ipcRenderer.invoke('games:add', exe, name),
    remove: (id) => ipcRenderer.invoke('games:remove', id),
    setWiki: (id, address) => ipcRenderer.invoke('games:set-wiki', id, address),
    wikiChoices: (id) => ipcRenderer.invoke('games:wiki-choices', id)
  },
  modpacks: {
    list: () => ipcRenderer.invoke('modpacks:list'),
    current: () => ipcRenderer.invoke('modpacks:current'),
    indexStatus: () => ipcRenderer.invoke('modpacks:index-status'),
    rebuildIndex: () => ipcRenderer.invoke('modpacks:rebuild-index'),
    clearIndex: () => ipcRenderer.invoke('modpacks:clear-index')
  },
  localModels: {
    list: () => ipcRenderer.invoke('local-models:list'),
    download: (id) => ipcRenderer.invoke('local-models:download', id),
    cancel: (id) => ipcRenderer.invoke('local-models:cancel', id),
    remove: (id) => ipcRenderer.invoke('local-models:remove', id),
    onChange: (callback) => listen<[LocalModelStatus[]]>('local-models:changed', callback)
  },
  voice: {
    models: () => ipcRenderer.invoke('voice:models'),
    speak: (text, options) => ipcRenderer.invoke('voice:speak', text, options),
    stop: () => ipcRenderer.invoke('voice:stop'),
    download: (id) => ipcRenderer.invoke('voice:download', id),
    remove: (id) => ipcRenderer.invoke('voice:remove', id),
    onModels: (callback) => listen<[SpeechModelStatus[]]>('voice:models', callback),
    onSay: (callback) => listen<[SayRequest]>('voice:say', callback),
    onHush: (callback) => listen<[]>('voice:hush', callback)
  },
  session: {
    get: () => ipcRenderer.invoke('session:get'),
    update: (patch) => ipcRenderer.invoke('session:update', patch)
  },
  toast: {
    hide: () => ipcRenderer.invoke('toast:hide'),
    setHeight: (height) => ipcRenderer.invoke('toast:set-height', height),
    onShow: (callback) => listen<[string]>('toast:show', callback),
    ready: () => ipcRenderer.invoke('toast:ready'),
    doneSpeaking: (failed) => ipcRenderer.invoke('toast:done-speaking', failed)
  },
  screen: {
    onStart: (callback) => listen<[ScreenStart]>('screen:start', callback),
    onStop: (callback) => listen<[]>('screen:stop', callback),
    onGrab: (callback) => listen<[number, Box]>('screen:grab', callback),
    measure: (m) => ipcRenderer.invoke('screen:measure', m),
    grabbed: (id, png) => ipcRenderer.invoke('screen:grabbed', id, png)
  },
  overlay: {
    hide: () => ipcRenderer.invoke('overlay:hide'),
    show: () => ipcRenderer.invoke('overlay:show'),
    setHeight: (height) => ipcRenderer.invoke('overlay:set-height', height),
    takeScreenshot: () => ipcRenderer.invoke('overlay:take-screenshot'),
    warmUp: () => ipcRenderer.invoke('overlay:warm-up'),
    onShown: (callback) => listen<[boolean]>('overlay:shown', callback),
    onListen: (callback) => listen('overlay:listen', callback),
    onListenQuietly: (callback) => listen('overlay:listen-quietly', callback),
    onUnheard: (callback) => listen('overlay:unheard', callback)
  }
}

contextBridge.exposeInMainWorld('api', api)
