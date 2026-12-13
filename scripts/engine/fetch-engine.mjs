/* eslint-disable @typescript-eslint/explicit-function-return-type -- plain Node script */
// Puts GameMate's AI engine (llama.cpp's llama-server, see manifest.json) into vendor/llama.cpp,
// from where electron-builder copies it into the installer (resources/engine). GameMate never
// downloads the engine itself: it ships inside the installer.
//
//   node scripts/engine/fetch-engine.mjs               download the pinned release zip
//   node scripts/engine/fetch-engine.mjs --zip <file>  use a zip that's already on this PC
//   node scripts/engine/fetch-engine.mjs --check       only check vendor/llama.cpp
//
// The zip must match the pinned size and SHA-256, only the files listed in the manifest are
// unpacked, and each must match its own SHA-256, or nothing is kept.
import { execFileSync } from 'child_process'
import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'fs'
import { writeFile } from 'fs/promises'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const manifest = JSON.parse(readFileSync(join(root, 'scripts', 'engine', 'manifest.json'), 'utf8'))
const target = join(root, 'vendor', 'llama.cpp')
const args = process.argv.slice(2)

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

// The names of the files in `dir` that are missing, changed or not in the manifest.
function problems(dir) {
  if (!existsSync(dir)) return ['(folder missing)']
  const wanted = new Set(manifest.files.map((f) => f.name))
  const found = []
  for (const f of manifest.files) {
    const file = join(dir, f.name)
    if (!existsSync(file) || statSync(file).size !== f.size || sha256(file) !== f.sha256) {
      found.push(f.name)
    }
  }
  for (const name of readdirSync(dir)) if (!wanted.has(name)) found.push(`${name} (not listed)`)
  return found
}

if (args.includes('--check')) {
  const bad = problems(target)
  if (bad.length) {
    console.error(`vendor/llama.cpp doesn't match scripts/engine/manifest.json: ${bad.join(', ')}`)
    process.exit(1)
  }
  console.log(`vendor/llama.cpp is llama.cpp ${manifest.version}, every file checked.`)
  process.exit(0)
}

if (!problems(target).length) {
  console.log(`vendor/llama.cpp already has llama.cpp ${manifest.version}.`)
  process.exit(0)
}

const work = join(root, 'vendor', 'llama.cpp.partial')
rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })

let zip
const given = args.indexOf('--zip')
if (given >= 0) {
  zip = resolve(args[given + 1] ?? '')
} else {
  zip = join(work, 'engine.zip')
  console.log(`Downloading ${manifest.zip.url}`)
  const res = await fetch(manifest.zip.url)
  if (!res.ok) throw new Error(`The download failed: HTTP ${res.status}`)
  await writeFile(zip, Buffer.from(await res.arrayBuffer()))
}

if (statSync(zip).size !== manifest.zip.size || sha256(zip) !== manifest.zip.sha256) {
  rmSync(work, { recursive: true, force: true })
  throw new Error('The engine zip does not match the pinned size and SHA-256.')
}

const files = join(work, 'files')
mkdirSync(files)
// Windows 10 and 11 have bsdtar, which unpacks zip files; elsewhere tar is bsdtar too.
const tar =
  process.platform === 'win32'
    ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar'
execFileSync(tar, ['-xf', zip, '-C', files, ...manifest.files.map((f) => f.name)])

const bad = problems(files)
if (bad.length) {
  rmSync(work, { recursive: true, force: true })
  throw new Error(`Unpacked files don't match the manifest: ${bad.join(', ')}`)
}
rmSync(target, { recursive: true, force: true })
renameSync(files, target)
rmSync(work, { recursive: true, force: true })
console.log(
  `vendor/llama.cpp now has llama.cpp ${manifest.version} (${manifest.files.length} files).`
)
