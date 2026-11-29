// The game GameMate is helping with right now: followed automatically when the player is in a
// game (only after they allowed detection), or picked by the player. For Minecraft this also
// works out the modpack in use.
import { basename } from 'path'
import { foregroundHandle, windowProgram, type WindowProgram } from '../system/foreground'
import { getSettings, updateSettings } from '../system/settings'
import type { WikiSite } from './wiki'
import { MINECRAFT, savedGameProfile, type GameProfile } from './catalog'
import { listVersions } from './minecraft'
import { gameDirOfProcess, readModpack, type Modpack } from './modpacks'
import { BoundedCache } from '../../shared/boundedCache'
import { officialSourcesFor, type OfficialGame } from './officialSources'
import { knownGames, resolveGame } from '../search/games'

const MODPACK_CACHE_MS = 60_000

export function allGames(): GameProfile[] {
  return [MINECRAFT, ...getSettings().games.map(savedGameProfile)]
}

export function gameById(id: string): GameProfile {
  return allGames().find((g) => g.id === id) ?? MINECRAFT
}

export function currentGame(): GameProfile {
  return gameById(getSettings().currentGame)
}

const folder = (path: string): string =>
  path.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase() + '\\'

// Which game a program is: by its folder (scanned games) or file name (added games, Minecraft).
export function matchGame(
  program: { exe: string; title: string },
  games: GameProfile[]
): GameProfile | null {
  const path = program.exe.replace(/\//g, '\\').toLowerCase()
  const exe = basename(path)
  for (const game of games) {
    if (game.installDir && path.startsWith(folder(game.installDir))) return game
    if (!game.exes.some((e) => (typeof e === 'string' ? e === exe : e.test(exe)))) continue
    if (!game.title && !game.pathHint) return game
    if (game.title?.test(program.title) || game.pathHint?.test(program.exe)) return game
  }
  return null
}

// The Minecraft process seen most recently, to find its modpack.
let minecraftPid: number | null = null

// The game in the window in front, if it is one. Nothing is looked at without the player's OK.
export function foregroundGame(): { game: GameProfile; program: WindowProgram } | null {
  if (!getSettings().deviceConsent) return null
  const handle = foregroundHandle()
  const program = handle && windowProgram(handle)
  if (!program) return null
  // GAMEMATE_GAME_WINDOW lets developers treat another window as a game for testing.
  const test = process.env.GAMEMATE_GAME_WINDOW
  const game =
    test && new RegExp(test).test(program.title)
      ? gameById(process.env.GAMEMATE_GAME_ID ?? 'minecraft')
      : matchGame(program, allGames())
  if (!game) return null
  if (game.id === 'minecraft') minecraftPid = program.pid
  return { game, program }
}

// When the player is in a game (shortcut pressed, companion watching), make it the current one.
export function followForegroundGame(): { game: GameProfile; program: WindowProgram } | null {
  const found = foregroundGame()
  const settings = getSettings()
  if (found && settings.autoDetectGame && settings.currentGame !== found.game.id) {
    updateSettings({ currentGame: found.game.id })
  }
  return found
}

const packs = new BoundedCache<Modpack | null>(4, MODPACK_CACHE_MS)
let running: { pid: number; dir: string | null } | null = null

async function cachedModpack(dir: string): Promise<Modpack | null> {
  if (packs.has(dir)) return packs.get(dir) ?? null
  const pack = await readModpack(dir)
  packs.set(dir, pack)
  // Reads the pack's mod files in the background, so its first question finds them ready.
  if (pack) {
    void import('./mods/service')
      .then((index) => index.ensureIndex(pack.path))
      .catch(() => undefined)
  }
  return pack
}

// The modpack in use: the player's choice, or the one the running Minecraft was started from.
export async function currentModpack(): Promise<Modpack | null> {
  const { minecraftModpack: choice, deviceConsent } = getSettings()
  if (!deviceConsent || choice === '') return null
  if (choice !== 'auto') return cachedModpack(choice)
  if (minecraftPid && running?.pid !== minecraftPid) {
    running = { pid: minecraftPid, dir: await gameDirOfProcess(minecraftPid) }
  }
  return running?.dir ? cachedModpack(running.dir) : null
}

// The newest recipe data GameMate has.
export function latestRecipeVersion(): string {
  return listVersions()[0]
}

// GameMate's recipe data closest to a pack's Minecraft version ("1.20.1" -> "1.20.4"), or null.
function recipeVersionFor(minecraftVersion: string): string | null {
  const versions = listVersions()
  if (versions.includes(minecraftVersion)) return minecraftVersion
  const [major, minor] = minecraftVersion.split('.')
  return versions.find((v) => v.split('.').slice(0, 2).join('.') === `${major}.${minor}`) ?? null
}

export interface GameContext {
  // The game's id in GameMate ("minecraft", "steam-730", …).
  id?: string
  name: string
  wiki?: WikiSite
  // Where the game's official news and patch notes are published, when GameMate knows.
  official?: OfficialGame | null
  minecraft?: {
    // Version of GameMate's recipe data to use (null: none close enough).
    recipeVersion: string | null
    // Shown to the model, e.g. "Java Edition 26.1.2" ('' when not known).
    edition: string
    modpack: Modpack | null
  }
}

// One of the player's games (other than the current one) that the question names: by name, a
// short form ("cs2"), in another script, or with a typo (search/games.ts).
export function mentionedGame(question: string): GameProfile | null {
  const games = allGames()
  const known = knownGames(games.map((g) => ({ id: g.id, name: g.name })))
  const current = getSettings().currentGame
  const found = resolveGame(question, known.find((g) => g.id === current) ?? null, known)
  if (!found.other || !found.game?.id) return null
  return games.find((g) => g.id === found.game!.id) ?? null
}

// What the assistant needs to know about the game a question is about: the one the question
// names, or else the current game.
export async function gameContext(question = ''): Promise<GameContext> {
  const game = mentionedGame(question) ?? currentGame()
  const known = {
    id: game.id,
    name: game.name,
    wiki: game.wiki,
    official: officialSourcesFor(game)
  }
  if (game.id !== 'minecraft') return known
  const modpack = await currentModpack()
  return {
    ...known,
    minecraft: modpack?.minecraftVersion
      ? {
          recipeVersion: recipeVersionFor(modpack.minecraftVersion),
          edition: `Java Edition ${modpack.minecraftVersion}`,
          modpack
        }
      : { recipeVersion: latestRecipeVersion(), edition: '', modpack }
  }
}
