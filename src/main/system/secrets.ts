// The player's API keys, one file per online AI, encrypted with Windows' per-user protection
// (DPAPI via safeStorage). They stay in the main process: a window can set or clear a key, but
// never read it back.
import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { CLOUD_PROVIDERS, type CloudProvider } from '../../shared/providers'
import { t } from './i18n'

const file = (id: CloudProvider): string => join(app.getPath('userData'), `key-${id}.bin`)
// Where GameMate 0.5.2 and earlier kept the Gemini key.
const oldGeminiFile = (): string => join(app.getPath('userData'), 'gemini-key.bin')
const cached = new Map<CloudProvider, string | null>()

function read(path: string): string | null {
  try {
    return safeStorage.decryptString(readFileSync(path)) || null
  } catch {
    return null
  }
}

// Moves the Gemini key to its new file. The old one goes only once the new one reads back the
// same; until then (Windows can't decrypt or encrypt right now) it stays and is used as it is.
function takeOverOldKey(): string | null {
  const key = read(oldGeminiFile())
  if (!key) return null
  try {
    if (!safeStorage.isEncryptionAvailable()) return key
    writeFileSync(file('gemini'), safeStorage.encryptString(key))
    if (read(file('gemini')) === key) rmSync(oldGeminiFile(), { force: true })
  } catch (error) {
    console.warn('Could not move the Gemini key to its new file:', error)
  }
  return key
}

export function getKey(id: CloudProvider): string | null {
  const known = cached.get(id)
  if (known !== undefined) return known
  let key = read(file(id))
  if (!key && id === 'gemini' && existsSync(oldGeminiFile())) key = takeOverOldKey()
  cached.set(id, key)
  return key
}

export const hasKey = (id: CloudProvider): boolean => getKey(id) !== null

export function setKey(id: CloudProvider, key: string): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error(t('errors.cloud.cantEncrypt'))
  writeFileSync(file(id), safeStorage.encryptString(key))
  if (id === 'gemini') rmSync(oldGeminiFile(), { force: true })
  cached.set(id, key)
}

export function clearKey(id: CloudProvider): void {
  rmSync(file(id), { force: true })
  if (id === 'gemini') rmSync(oldGeminiFile(), { force: true })
  cached.set(id, null)
}

export function clearAllKeys(): void {
  for (const id of CLOUD_PROVIDERS) clearKey(id)
}
