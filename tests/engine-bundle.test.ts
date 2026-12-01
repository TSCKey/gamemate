import { readFileSync, readdirSync, statSync } from 'fs'
import { join, sep } from 'path'
import { describe, expect, it } from 'vitest'
import { ENGINE_EXE, engineDirFor, engineExeFor } from '../src/main/ai/enginePath'

const root = join(__dirname, '..')
const manifest = JSON.parse(
  readFileSync(join(root, 'scripts', 'engine', 'manifest.json'), 'utf8')
) as {
  version: string
  zip: { url: string; size: number; sha256: string }
  files: { name: string; size: number; sha256: string }[]
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx|mts)$/.test(name) ? [path] : []
  })
}

describe('the bundled AI engine', () => {
  it('runs from the installed app’s resources, or from vendor/ when run from source', () => {
    const installed = { packaged: true, resourcesPath: 'C:\\GameMate\\resources', appPath: 'x' }
    expect(engineDirFor(installed)).toBe(join('C:\\GameMate\\resources', 'engine'))
    expect(engineExeFor(installed)).toBe(join('C:\\GameMate\\resources', 'engine', ENGINE_EXE))
    const source = { packaged: false, resourcesPath: 'unused', appPath: 'C:\\src\\gamemate' }
    expect(engineDirFor(source)).toBe(join('C:\\src\\gamemate', 'vendor', 'llama.cpp'))
    // Never from the player's data folder, where 0.5.2 and earlier downloaded it.
    expect(engineExeFor(installed)).not.toContain(`${sep}gamemate${sep}engine`)
  })

  it('is pinned: one release zip and every file it uses, each with its SHA-256', () => {
    expect(manifest.zip.url).toMatch(
      /^https:\/\/github\.com\/ggml-org\/llama\.cpp\/releases\/download\/b\d+\//
    )
    expect(manifest.zip.url).toContain(manifest.version)
    expect(manifest.zip.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(manifest.files.map((f) => f.name)).toContain(ENGINE_EXE)
    for (const file of manifest.files) {
      expect(file.name).toMatch(/^[\w.-]+\.(exe|dll)$/)
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(file.size).toBeGreaterThan(0)
    }
  })

  it('goes into the installer next to the app, not inside its archive', () => {
    const config = readFileSync(join(root, 'electron-builder.yml'), 'utf8')
    expect(config).toMatch(/- from: vendor\/llama\.cpp\s+to: engine/)
    const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts
    expect(scripts['build:win']).toMatch(/^npm run engine && /)
  })

  it('is never downloaded by GameMate, and neither is any other program', () => {
    const offenders: string[] = []
    for (const file of sourceFiles(join(root, 'src'))) {
      const text = readFileSync(file, 'utf8')
      if (/releases\/download|https?:\/\/[^\s'"`]+\.(exe|dll|msi|zip|bat|cmd|ps1)\b/i.test(text)) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('isn’t described to the player as a download', () => {
    const en = readFileSync(join(root, 'src', 'shared', 'i18n', 'en.json'), 'utf8')
    expect(en).not.toMatch(/engine[^."]*GitHub|installs GameMate's AI engine/i)
    for (const doc of ['PRIVACY.md', 'TERMS.md']) {
      expect(readFileSync(join(root, 'docs', doc), 'utf8')).not.toMatch(/AI engine[^.]*GitHub/)
    }
  })
})
