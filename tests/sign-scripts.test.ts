import { execFileSync } from 'child_process'
import { createHash } from 'crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '..')
const run = (script: string, ...args: string[]): string =>
  execFileSync(process.execPath, [join(root, 'scripts', 'sign', script), ...args], {
    cwd: root,
    encoding: 'utf8'
  })

describe('the signed release', () => {
  it('describes the signed installer in latest.yml, so updates accept it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gm-sign-'))
    const exe = join(dir, 'GameMate-Setup-9.9.9.exe')
    writeFileSync(exe, 'signed bytes')
    writeFileSync(`${exe}.blockmap`, 'old')
    writeFileSync(
      join(dir, 'latest.yml'),
      'version: 9.9.9\nfiles:\n  - url: GameMate-Setup-9.9.9.exe\n    sha512: old\n    size: 1\npath: GameMate-Setup-9.9.9.exe\nsha512: old\nreleaseDate: x\n'
    )
    run('refresh-latest-yml.mjs', exe)
    const sha512 = createHash('sha512').update('signed bytes').digest('base64')
    const latest = readFileSync(join(dir, 'latest.yml'), 'utf8')
    expect(
      latest.split(`sha512: ${sha512}
`)
    ).toHaveLength(3)
    expect(latest).toContain(`size: ${'signed bytes'.length}`)
    expect(existsSync(`${exe}.blockmap`)).toBe(false)
  })

  it('makes installed copies refuse updates not signed by the publisher', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gm-app-'))
    mkdirSync(join(dir, 'resources'))
    run('write-app-update-yml.mjs', dir, 'SignPath Foundation')
    const yml = readFileSync(join(dir, 'resources', 'app-update.yml'), 'utf8')
    expect(yml).toContain('owner: TSCKey\nrepo: gamemate\nprovider: github\nreleaseType: release\n')
    expect(yml).toContain('publisherName:\n  - SignPath Foundation\n')
  })
})
