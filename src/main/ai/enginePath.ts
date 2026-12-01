// Where GameMate's AI engine (llama.cpp's llama-server) is. It ships inside the installer, in
// resources/engine next to the app (electron-builder's extraResources, never inside app.asar), and
// is never downloaded or changed after installing. Running from source, it is in vendor/llama.cpp,
// put there by scripts/engine/fetch-engine.mjs.
import { join } from 'path'

export interface EngineLocation {
  // app.isPackaged
  packaged: boolean
  // process.resourcesPath: the installed app's resources folder.
  resourcesPath: string
  // app.getAppPath(): the project folder when running from source.
  appPath: string
}

export const ENGINE_EXE = 'llama-server.exe'

export function engineDirFor(where: EngineLocation): string {
  return where.packaged
    ? join(where.resourcesPath, 'engine')
    : join(where.appPath, 'vendor', 'llama.cpp')
}

export function engineExeFor(where: EngineLocation): string {
  return join(engineDirFor(where), ENGINE_EXE)
}
