// Builds GameMate's Microsoft Store package (dist/GameMate-<version>.appx) from the app built by
// `npm run build`, with the AI engine from vendor/llama.cpp (npm run engine).
//
//   node scripts/store/build-msix.mjs          for uploading to Partner Center
//   node scripts/store/build-msix.mjs --test   with test values, for installing on this PC
//   node scripts/store/build-msix.mjs --if-ready   skips quietly until the identity is filled in
//
// The product identity comes from build/store-identity.json (Partner Center → Product identity).
import { existsSync, readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { Arch, Platform, build } from 'electron-builder'
import { TEST_IDENTITY, identityProblems } from './identity.mjs'

const test = process.argv.includes('--test')
const saved = JSON.parse(readFileSync(join('build', 'store-identity.json'), 'utf8'))
const identity = test ? { ...saved, ...TEST_IDENTITY } : saved
const problems = identityProblems(identity)
if (problems.length && process.argv.includes('--if-ready')) {
  console.log('No Microsoft Store package: build/store-identity.json isn’t filled in yet.')
  process.exit(0)
}
if (problems.length) {
  console.error(
    `build/store-identity.json isn't filled in yet: ${problems.join(', ')}.\n` +
      'Reserve the name in Partner Center and copy its Product identity there, or build a local ' +
      'test package with --test.'
  )
  process.exit(1)
}

// makeappx and makepri from the Windows SDK on this PC (also on GitHub's Windows runners):
// electron-builder's own older copies don't start on current Windows 11.
if (!process.env.ELECTRON_BUILDER_WINDOWS_KITS_PATH) {
  const bin = join(
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
    'Windows Kits',
    '10',
    'bin'
  )
  const kit = (existsSync(bin) ? readdirSync(bin) : [])
    .filter((v) => /^10\.\d+\.\d+\.\d+$/.test(v))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((v) => join(bin, v, 'x64'))
    .filter((dir) => existsSync(join(dir, 'makeappx.exe')) && existsSync(join(dir, 'makepri.exe')))
    .at(-1)
  if (!kit) {
    console.error('The Windows SDK (makeappx.exe and makepri.exe) is needed to build the package.')
    process.exit(1)
  }
  process.env.ELECTRON_BUILDER_WINDOWS_KITS_PATH = kit
  console.log(`Using the Windows SDK in ${kit}`)
}

await build({
  targets: Platform.WINDOWS.createTarget(['appx'], Arch.x64),
  publish: 'never',
  config: {
    appx: {
      identityName: identity.identityName,
      publisher: identity.publisher,
      publisherDisplayName: identity.publisherDisplayName
    }
  }
})
