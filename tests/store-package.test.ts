// The Microsoft Store package (MSIX): its identity, capabilities, languages and images.
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../src/shared/languages'
import { TEST_IDENTITY, identityProblems } from '../scripts/store/identity.mjs'

const root = join(__dirname, '..')
const builder = readFileSync(join(root, 'electron-builder.yml'), 'utf8')
const appx = builder.slice(builder.indexOf('\nappx:'), builder.indexOf('\nmac:'))

describe('the Microsoft Store package', () => {
  it('is built only with Partner Center’s product identity, or with test values on purpose', () => {
    const saved = JSON.parse(readFileSync(join(root, 'build', 'store-identity.json'), 'utf8'))
    expect(saved.publisherDisplayName).toBeTruthy()
    expect(
      identityProblems({ identityName: null, publisher: null, publisherDisplayName: 'x' })
    ).toHaveLength(2)
    expect(
      identityProblems({
        identityName: '12345TSCKey.GameMate',
        publisher: 'CN=1A2B3C4D-1A2B-3C4D-5E6F-1A2B3C4D5E6F',
        publisherDisplayName: 'Omar Abulebda'
      })
    ).toEqual([])
    expect(identityProblems({ ...TEST_IDENTITY, publisherDisplayName: 'x' })).toEqual([])
    expect(
      identityProblems({ ...TEST_IDENTITY, publisher: 'CN=Omar', publisherDisplayName: 'x' })
    ).toHaveLength(1)
  })

  it('carries the Store’s identity and the name reserved there', () => {
    const saved = JSON.parse(readFileSync(join(root, 'build', 'store-identity.json'), 'utf8'))
    expect(identityProblems(saved)).toEqual([])
    expect(saved.identityName).toBe('TSCKey.GameMate')
    expect(appx).toMatch(/^ {2}displayName: Game Mate$/m)
  })

  it('asks only for what GameMate uses: running as a desktop app, and the microphone', () => {
    const capabilities = [...appx.matchAll(/^\s+- (\w+)$/gm)].map((m) => m[1])
    expect(capabilities).toContain('runFullTrust')
    expect(capabilities).toContain('microphone')
    expect(capabilities).not.toContain('webcam')
    expect(capabilities).not.toContain('location')
  })

  it('lists every language GameMate speaks for the Store', () => {
    const listed = [...appx.matchAll(/^\s+- ([a-z]{2})-[A-Z]{2}$/gm)].map((m) => m[1])
    expect(listed.sort()).toEqual(LANGUAGES.map((l) => l.code).sort())
  })

  it('has its own tile and logo images at both scales', () => {
    for (const name of ['StoreLogo', 'Square44x44Logo', 'Square150x150Logo', 'Wide310x150Logo']) {
      for (const scale of [100, 200]) {
        expect(existsSync(join(root, 'build', 'appx', `${name}.scale-${scale}.png`))).toBe(true)
      }
    }
  })

  it('leaves a developer’s working folders out of the app', () => {
    expect(builder).toContain("'!{.claude,.superpowers,.signpath,dist}/**'")
  })

  it('is built with the checked AI engine', () => {
    const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts
    expect(scripts['build:store']).toMatch(/^npm run engine && npm run build && /)
  })

  it('is built by the release workflow once the identity is filled in, never published', () => {
    const workflow = readFileSync(join(root, '.github', 'workflows', 'release.yml'), 'utf8')
    expect(workflow).toContain('build-msix.mjs --if-ready')
    expect(workflow).toContain('name: microsoft-store-package')
    expect(workflow).not.toMatch(/files=\([^)]*appx/)
  })
})
