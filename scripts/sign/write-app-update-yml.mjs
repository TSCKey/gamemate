/* eslint-disable @typescript-eslint/explicit-function-return-type -- plain Node script */
// Writes resources/app-update.yml (where installed copies look for updates, and whose publisher
// must have signed an update) into an app folder built with `electron-builder --dir`. A normal
// `electron-builder --win` writes it itself; the signed release builds the installer from an app
// folder that was signed in between (`--prepackaged`), which skips that step.
//
//   node scripts/sign/write-app-update-yml.mjs dist/win-unpacked "SignPath Foundation"
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

const [dir, publisher] = process.argv.slice(2)
if (!dir || !publisher) throw new Error('Usage: write-app-update-yml.mjs <app folder> <publisher>')
const config = readFileSync('electron-builder.yml', 'utf8')
const value = (key) => config.match(new RegExp(`^  ${key}: (.+)$`, 'm'))?.[1].trim()
const lines = [
  `owner: ${value('owner')}`,
  `repo: ${value('repo')}`,
  `provider: ${value('provider')}`,
  `releaseType: ${value('releaseType')}`,
  `publisherName:`,
  `  - ${publisher}`,
  `updaterCacheDirName: gamemate-updater`
]
if (lines.some((l) => l.includes('undefined')))
  throw new Error('publish is missing in electron-builder.yml')
writeFileSync(join(dir, 'resources', 'app-update.yml'), `${lines.join('\n')}\n`)
console.log(lines.join('\n'))
