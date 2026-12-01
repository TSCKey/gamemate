// What GameMate's updates rely on: version order, release pages and notes, and the release
// setup (electron-builder.yml and the release workflow) that publishes the update files.
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  RELEASES_OWNER,
  RELEASES_REPO,
  compareVersions,
  isReleasePage,
  notesExcerpt,
  patchNotesUrl,
  releaseHtmlToMarkdown,
  releasePage
} from '../src/shared/updates'
import { parseMarkdown } from '../src/renderer/src/legal/markdown'

const ROOT = join(__dirname, '..')
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8')

describe('versions', () => {
  it('are compared by their numbers, a pre-release before its release', () => {
    expect(compareVersions('0.10.0', '0.9.1')).toBeGreaterThan(0)
    expect(compareVersions('0.5.1', '0.5.1')).toBe(0)
    expect(compareVersions('v0.6.0', '0.5.1')).toBeGreaterThan(0)
    expect(compareVersions('0.6.0-beta.1', '0.6.0')).toBeLessThan(0)
    expect(compareVersions('0.6.0-beta.1', '0.5.1')).toBeGreaterThan(0)
    expect(compareVersions('nonsense', '0.0.1')).toBeLessThan(0)
  })
})

describe('release pages and notes', () => {
  it('point at GameMate’s own GitHub releases, over HTTPS', () => {
    expect(releasePage('0.6.0')).toBe('https://github.com/TSCKey/gamemate/releases/tag/v0.6.0')
    expect(patchNotesUrl('v0.6.0', 'de')).toBe(
      'https://raw.githubusercontent.com/TSCKey/gamemate/v0.6.0/src/shared/patchNotes/0.6.0/de.md'
    )
    expect(isReleasePage(releasePage('0.6.0'))).toBe(true)
    expect(isReleasePage('https://github.com/TSCKey/gamemate/releases/tag/v0.6.0/../../x')).toBe(
      false
    )
    expect(isReleasePage('https://github.com/someone/else/releases/tag/v0.6.0')).toBe(false)
  })

  it('turn GitHub’s release text into GameMate’s Markdown, without the install section', () => {
    const html =
      '<h2>Answers from your modpack&#39;s mods</h2>\n<ul>\n<li>Reads <strong>mod files</strong> &amp; guides.</li>\n<li>Second</li>\n</ul>\n<p>A line<br>more</p>\n<h2>Installing</h2>\n<p>GameMate updates itself…</p>'
    const markdown = releaseHtmlToMarkdown(html)
    expect(markdown).toBe(
      "## Answers from your modpack's mods\n\n- Reads **mod files** & guides.\n- Second\n\nA line more"
    )
    expect(parseMarkdown(markdown).map((b) => b.type)).toEqual(['heading', 'list', 'paragraph'])
    expect(releaseHtmlToMarkdown('<script>alert(1)</script>plain')).toBe('plain')
  })

  it('are cut short for the notice, never reworded', () => {
    const notes = read('src/shared/patchNotes/0.4.0/en.md')
    const { markdown, more } = notesExcerpt(notes, 3)
    expect(more).toBe(true)
    const lines = markdown.split('\n').filter(Boolean)
    for (const line of lines) expect(notes).toContain(line)
    expect(lines.filter((l) => l.startsWith('- '))).toHaveLength(3)
    expect(notesExcerpt('- one\n- two', 3)).toEqual({ markdown: '- one\n- two', more: false })
  })
})

describe('the release setup', () => {
  it('publishes to the repository GameMate updates from', () => {
    const builder = read('electron-builder.yml')
    expect(builder).toMatch(
      new RegExp(
        `publish:[\\s\\S]*provider: github[\\s\\S]*owner: ${RELEASES_OWNER}[\\s\\S]*repo: ${RELEASES_REPO}`
      )
    )
    expect(builder).toMatch(/releaseType: release/)
    const dev = read('dev-app-update.yml')
    expect(dev).toContain(`owner: ${RELEASES_OWNER}`)
    expect(dev).toContain(`repo: ${RELEASES_REPO}`)
  })

  it('uploads the installer, its blockmap and latest.yml with each release', () => {
    const workflow = read('.github/workflows/release.yml')
    for (const file of [
      'GameMate-Setup-$version.exe',
      'GameMate-Setup-$version.exe.blockmap',
      'dist/latest.yml'
    ]) {
      expect(workflow).toContain(file)
    }
    expect(read('electron-builder.yml')).toContain('artifactName: GameMate-Setup-${version}.${ext}')
  })

  it('never replaces a published installer, so its download address always gives the same file', () => {
    const workflow = read('.github/workflows/release.yml')
    expect(workflow).not.toContain('--clobber')
    expect(workflow).toContain('Never replace a published file')
  })

  it('bundles the checked engine, and verifies signatures and their publisher when signing', () => {
    const workflow = read('.github/workflows/release.yml')
    expect(workflow).toMatch(/npm run engine[\s\S]*fetch-engine\.mjs --check[\s\S]*npm test/)
    expect(workflow).toContain('verify /pa /tw /v')
    expect(workflow).toContain('write-app-update-yml.mjs')
    expect(workflow).toContain('refresh-latest-yml.mjs')
    // No certificate, password or token is written into the workflow itself.
    expect(workflow).toContain('secrets.SIGNPATH_API_TOKEN')
    expect(workflow).not.toMatch(/api-token: (?!\$\{\{ secrets\.)/)
  })
})
