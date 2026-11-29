// What a modpack changes on top of its mods' own recipes: KubeJS and CraftTweaker scripts, and
// datapacks (KubeJS's data folder, the instance's datapacks, OpenLoader, Paxi, global packs, and
// each world's). Scripts are only read as text, never run: GameMate looks for the recipes they
// remove and the items they touch, so an answer can say the pack may differ from the mod.
import { readdir, readFile, stat } from 'fs/promises'
import { join, relative } from 'path'
import { lenientJson } from './metadata'
import { parseRecipe } from './jarScan'
import type { RecipeEntry } from './types'
import { fileSource, listEntries, readEntries } from './zip'

export interface PackRecipe extends RecipeEntry {
  // Where it comes from, e.g. "KubeJS data" or "datapack sawmill.zip".
  origin: string
}

export interface Overrides {
  // Which kinds of changes the pack has.
  kinds: string[]
  // Recipes the pack's scripts or datapacks remove: by recipe id, by what they make, or by an id
  // pattern (a script's regular expression, kept as text and only ever tested, never run).
  removedIds: string[]
  removedOutputs: string[]
  removedPatterns: string[]
  // Items a recipe script names: the pack may make or change their recipes.
  touched: string[]
  // What a script adds a recipe for ("event.shaped('minecolonies:supplychestdeployer', …)"), with
  // the script's path.
  added: { output: string; file: string }[]
  // Recipes from the pack's datapacks, which replace a mod's recipe of the same id.
  recipes: PackRecipe[]
  scripts: number
}

export const noOverrides = (): Overrides => ({
  kinds: [],
  removedIds: [],
  removedOutputs: [],
  removedPatterns: [],
  touched: [],
  added: [],
  recipes: [],
  scripts: 0
})

const LIMITS = { scriptBytes: 8 * 1024 * 1024, files: 4_000, recipes: 20_000, touched: 30_000 }
const QUOTED_ID = /['"`](#?[a-z0-9_.-]+:[a-z0-9_./-]+)['"`]/g
const CT_ID = /<(?:item|tag:items?|fluid|block):([a-z0-9_.-]+:[a-z0-9_./-]+)>/g

async function filesUnder(dir: string, match: RegExp, limit = LIMITS.files): Promise<string[]> {
  const out: string[] = []
  const walk = async (folder: string, depth: number): Promise<void> => {
    if (depth > 12 || out.length >= limit) return
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (out.length >= limit) return
      const path = join(folder, entry.name)
      if (entry.isDirectory()) await walk(path, depth + 1)
      else if (match.test(entry.name)) out.push(path)
    }
  }
  await walk(dir, 0)
  return out
}

// A KubeJS recipe script, read as text.
export function readKubeScript(text: string, file: string, out: Overrides): void {
  if (!/ServerEvents\.recipes|onEvent\(\s*['"]recipes['"]|\.recipes\b/.test(text)) return
  // event.remove({ id: 'a:b' }), event.remove({ output: 'a:b' }), event.remove({ id: /re/ })
  for (const call of text.matchAll(/\.remove\(\s*(\{[^)]*?\}|\[[^)]*?\])\s*\)/g)) {
    const body = call[1]
    for (const m of body.matchAll(/\b(id|output|mod)\s*:\s*(['"`])([^'"`]+)\2/g)) {
      if (m[1] === 'id') out.removedIds.push(m[3])
      else if (m[1] === 'output') out.removedOutputs.push(m[3])
      else out.removedPatterns.push(`^${m[3]}:`)
    }
    for (const m of body.matchAll(/\bid\s*:\s*\/((?:[^/\\\n]|\\.)+)\//g))
      out.removedPatterns.push(m[1])
  }
  // event.shaped('a:b', …), event.shapeless(Item.of('a:b', 2), …), event.recipes.create.mixing('a:b', …)
  for (const m of text.matchAll(
    /\.(?:shaped|shapeless|smelting|blasting|smoking|campfireCooking|stonecutting|smithing|recipes\.[a-zA-Z_.]+)\(\s*(?:Item\.of\(\s*)?['"`]([0-9]+x\s+)?(#?[a-z0-9_.-]+:[a-z0-9_./-]+)['"`]/g
  )) {
    if (out.added.length < 5_000) out.added.push({ output: m[2], file })
  }
  for (const m of text.matchAll(QUOTED_ID)) {
    if (out.touched.length < LIMITS.touched) out.touched.push(m[1])
  }
}

// A CraftTweaker script (.zs), read as text.
export function readZenScript(text: string, file: string, out: Overrides): void {
  for (const m of text.matchAll(/\.remove(?:ByName)?\(\s*"([a-z0-9_.-]+:[a-z0-9_./-]+)"\s*\)/g)) {
    out.removedIds.push(m[1])
  }
  for (const m of text.matchAll(/\.remove\(\s*<item:([a-z0-9_.-]+:[a-z0-9_./-]+)>/g)) {
    out.removedOutputs.push(m[1])
  }
  for (const m of text.matchAll(
    /\.add(?:Shaped|Shapeless|Recipe)?\(\s*"[^"]*"\s*,\s*<item:([a-z0-9_.-]+:[a-z0-9_./-]+)>/g
  )) {
    if (out.added.length < 5_000) out.added.push({ output: m[1], file })
  }
  for (const m of text.matchAll(CT_ID)) {
    if (out.touched.length < LIMITS.touched) out.touched.push(m[1])
  }
}

// A recipe file that only switches the recipe off ("conditions": [{"type": "forge:false"}]).
function isDisabled(text: string): boolean {
  if (!/false|"never"/.test(text)) return false
  try {
    const json = lenientJson(text) as Record<string, unknown>
    const conditions = (json['neoforge:conditions'] ??
      json.conditions ??
      json['fabric:load_conditions']) as { type?: string; condition?: string }[] | undefined
    return (
      Array.isArray(conditions) &&
      conditions.some((c) => /:(false|never)$/.test(c?.type ?? c?.condition ?? ''))
    )
  } catch {
    return false
  }
}

const RECIPE_PATH = /^data\/([a-z0-9_.-]+)\/recipes?\/(.+)\.json$/

function addRecipeFile(path: string, text: string, origin: string, out: Overrides): void {
  const m = RECIPE_PATH.exec(path)
  if (!m || out.recipes.length >= LIMITS.recipes) return
  const id = `${m[1]}:${m[2]}`
  if (isDisabled(text)) {
    out.removedIds.push(id)
    return
  }
  try {
    const recipe = parseRecipe(id, text)
    if (recipe) out.recipes.push({ ...recipe, origin })
  } catch {
    // A damaged recipe file: Minecraft skips it too.
  }
}

// A datapack folder or .zip.
async function readDatapack(path: string, origin: string, out: Overrides): Promise<void> {
  const info = await stat(path).catch(() => null)
  if (!info) return
  if (info.isDirectory()) {
    const data = join(path, 'data')
    for (const file of await filesUnder(data, /\.json$/)) {
      const rel = relative(path, file).replace(/\\/g, '/')
      if (!RECIPE_PATH.test(rel)) continue
      addRecipeFile(rel, await readFile(file, 'utf8').catch(() => ''), origin, out)
    }
    return
  }
  if (!/\.(zip|jar)$/i.test(path)) return
  const source = await fileSource(path).catch(() => null)
  if (!source) return
  try {
    const entries = (await listEntries(source)).filter((e) => RECIPE_PATH.test(e.name))
    await readEntries(source, entries.slice(0, LIMITS.recipes), (entry, data) =>
      addRecipeFile(entry.name, data.toString('utf8'), origin, out)
    )
  } catch {
    // Not a readable zip.
  } finally {
    await source.close?.()
  }
}

async function children(dir: string): Promise<string[]> {
  return (await readdir(dir).catch(() => [] as string[])).map((name) => join(dir, name))
}

// Everything the pack in this folder changes.
export async function readOverrides(instance: string): Promise<Overrides> {
  const out = noOverrides()
  const kubejs = join(instance, 'kubejs')
  let bytes = 0
  const scripts = [
    ...(await filesUnder(join(kubejs, 'server_scripts'), /\.js$/)),
    ...(await filesUnder(join(instance, 'scripts'), /\.zs$/))
  ]
  for (const file of scripts) {
    if (bytes > LIMITS.scriptBytes) break
    const text = await readFile(file, 'utf8').catch(() => '')
    bytes += text.length
    const rel = relative(instance, file).replace(/\\/g, '/')
    if (file.endsWith('.zs')) readZenScript(text, rel, out)
    else readKubeScript(text, rel, out)
    out.scripts++
  }
  if (scripts.some((f) => f.endsWith('.js'))) out.kinds.push('KubeJS')
  if (scripts.some((f) => f.endsWith('.zs'))) out.kinds.push('CraftTweaker')

  const before = out.recipes.length + out.removedIds.length
  await readDatapack(kubejs, 'KubeJS data', out)
  const packs = [
    ...(await children(join(instance, 'datapacks'))),
    ...(await children(join(instance, 'global_packs', 'required_data'))),
    ...(await children(join(instance, 'global_packs', 'optional_data'))),
    ...(await children(join(instance, 'config', 'openloader', 'packs'))),
    ...(await children(join(instance, 'config', 'openloader', 'data'))),
    ...(await children(join(instance, 'config', 'paxi', 'datapacks')))
  ]
  for (const world of await children(join(instance, 'saves'))) {
    packs.push(...(await children(join(world, 'datapacks'))))
  }
  for (const pack of packs.slice(0, 200)) {
    const name = relative(instance, pack).replace(/\\/g, '/')
    await readDatapack(pack, `datapack ${name}`, out)
  }
  if (out.recipes.length + out.removedIds.length > before) out.kinds.push('datapacks')

  out.removedIds = [...new Set(out.removedIds)]
  out.removedOutputs = [...new Set(out.removedOutputs)]
  out.removedPatterns = [...new Set(out.removedPatterns)].slice(0, 2_000)
  out.touched = [...new Set(out.touched)]
  return out
}

// A script's regular expression, tested safely: one that doesn't compile, or is long enough to
// be slow, is treated as not matching.
export function patternMatches(pattern: string, id: string): boolean {
  if (pattern.length > 300) return false
  try {
    return new RegExp(pattern).test(id)
  } catch {
    return false
  }
}

// How the pack changes recipes for an item or recipe, for the answer: removed, replaced, or
// named in a recipe script.
export function overrideNote(
  overrides: Overrides,
  { recipeIds, item }: { recipeIds: string[]; item: string | null }
): { removed: string[]; replaced: PackRecipe[]; scripted: boolean; added: string[] } {
  const removed = recipeIds.filter(
    (id) =>
      overrides.removedIds.includes(id) ||
      overrides.removedPatterns.some((p) => patternMatches(p, id))
  )
  if (item && overrides.removedOutputs.includes(item)) removed.push(`everything that makes ${item}`)
  const replaced = overrides.recipes.filter(
    (r) => recipeIds.includes(r.id) || (item !== null && r.result === item)
  )
  const added = item ? overrides.added.filter((a) => a.output === item).map((a) => a.file) : []
  const scripted = item !== null && overrides.touched.includes(item)
  return {
    removed: [...new Set(removed)],
    replaced: replaced.slice(0, 4),
    scripted,
    added: [...new Set(added)]
  }
}
