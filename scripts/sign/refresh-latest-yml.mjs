/* eslint-disable @typescript-eslint/explicit-function-return-type -- plain Node script */
// After the installer is signed (which changes its bytes), writes its new size and sha512 into
// latest.yml, so installed copies accept the signed file as the update. The blockmap of the
// unsigned installer no longer matches and is deleted: updates then download the whole file.
//
//   node scripts/sign/refresh-latest-yml.mjs dist/GameMate-Setup-0.6.0.exe
import { createHash } from 'crypto'
import { readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { basename, dirname, join } from 'path'

const installer = process.argv[2]
if (!installer) throw new Error('Usage: refresh-latest-yml.mjs <installer.exe>')
const latest = join(dirname(installer), 'latest.yml')
const name = basename(installer)
const sha512 = createHash('sha512').update(readFileSync(installer)).digest('base64')
const size = statSync(installer).size

let text = readFileSync(latest, 'utf8')
if (!text.includes(`url: ${name}`) || !text.includes(`path: ${name}`)) {
  throw new Error(`latest.yml doesn't describe ${name}.`)
}
text = text.replace(/^(\s*sha512: ).*$/gm, `$1${sha512}`).replace(/^(\s*size: )\d+$/gm, `$1${size}`)
writeFileSync(latest, text)
rmSync(`${installer}.blockmap`, { force: true })
console.log(`latest.yml now describes the signed ${name}: ${size} bytes, sha512 ${sha512}`)
