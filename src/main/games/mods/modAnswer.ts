// Turns what the mod index found into what the AI is given: the thing, the mod and the installed
// version it belongs to, and the facts the pack's files hold about it (recipes and uses, the
// mod's own kind of recipe for rituals and machines, the guide-book page, the multiblock's
// blocks, what the pack changes). Facts only: when the files name a thing but say nothing about
// how to make or do it (it is done in the mod's code), that is said, and the AI is told not to
// make the steps up.
import { fold } from '../../search/text'
import { nameTerms } from '../../search/fuzzy'
import { nameFromId } from './jarScan'
import { overrideNote } from './overrides'
import type { PackMod, PackSummary } from './packIndex'
import { recipesFor, type ModHit, type PackSearch, type RecipeRef } from './modSearch'
import type { JarIndex, PackEntry, PackOrigin, RecipeEntry } from './types'

// What GameMate calls each kind for the player.
export type FindingKind =
  | 'item'
  | 'block'
  | 'entity'
  | 'ritual'
  | 'process'
  | 'multiblock'
  | 'guide'
  | 'advancement'
  | 'mod'
  | 'concept'
  | 'quest'
  | 'chapter'
  | 'npc'

export interface ModLink {
  label: string
  url: string
  // 'wiki', 'docs', 'mod page', 'issues'
  kind: string
}

export interface Finding {
  kind: FindingKind
  title: string
  id: string
  mod: PackMod | null
  // For the AI: the facts, plain text.
  text: string
  // The pack's files say how to make or do it (a recipe, a guide page), or only name it.
  hasSteps: boolean
  // The pack changes this thing's recipes (KubeJS, CraftTweaker, a datapack).
  changedByPack: boolean
  // The pack's quests or characters say how to get it and no recipe does: the mod's wiki would
  // only tell of another way.
  packsOwnWay?: boolean
  links: ModLink[]
  // From the pack's own files rather than a mod's: which kind of file, and its path in the pack.
  origin?: { from: PackOrigin; file: string }
  // How the question's name fits this one: the same, the same with typos corrected or a part
  // left out, or only some of its words ('near').
  match: 'exact' | 'close' | 'near'
}

// The mod's own wiki or documentation site, when GameMate knows one.
export interface WikiRef {
  name: string
  url: string
  kind: 'mediawiki' | 'docs'
}

export interface Details {
  // A jar's saved index, for a recipe's full content (cached by the caller).
  jar: (index: number) => Promise<JarIndex | null>
}

const VANILLA_TYPES: Record<string, string> = {
  'minecraft:crafting_shaped': 'Crafting table (shaped)',
  'minecraft:crafting_shapeless': 'Crafting table (shapeless)',
  'minecraft:crafting_transmute': 'Crafting table',
  'minecraft:smelting': 'Furnace',
  'minecraft:blasting': 'Blast furnace',
  'minecraft:smoking': 'Smoker',
  'minecraft:campfire_cooking': 'Campfire',
  'minecraft:stonecutting': 'Stonecutter',
  'minecraft:smithing_transform': 'Smithing table',
  'minecraft:smithing_trim': 'Smithing table (trim)'
}

// What the AI is told each kind of pack file is.
const ORIGIN: Record<PackOrigin, string> = {
  quests: "the pack's quest files",
  lang: "the pack's language files",
  data: "the pack's data files",
  scripts: "the pack's scripts",
  config: "the pack's configs",
  guide: "the pack's guide pages"
}

// What a thing the pack defines is.
const PACK_KIND: Partial<Record<PackEntry['type'], string>> = {
  quest: "a quest in the pack's quest book",
  chapter: "a chapter of the pack's quest book",
  npc: 'a character (an NPC the player talks to: story, tasks, rewards or a shop)',
  entity: 'a mob or boss the pack sets up',
  concept: 'something the pack itself names'
}

// A match for a guide page, a recipe kind or an advancement is about its subject, not its name.
const NAMED_LOOSELY = new Set(['guide', 'advancement', 'mechanic', 'multiblock', 'chapter'])

export function matchOf(hit: ModHit): Finding['match'] {
  if (hit.exact) return 'exact'
  if (hit.coverage < 1 || hit.inName === 0 || hit.loose) return 'near'
  return hit.typo || !NAMED_LOOSELY.has(hit.doc.kind) ? 'close' : 'exact'
}

// The part of a text that names a thing, with what stands around it, cut at line ends.
export function excerpt(text: string, name: string, max: number): string {
  if (text.length <= max) return text
  const at = fold(text).indexOf(fold(name))
  if (at < max * 0.7) return `${text.slice(0, max).trimEnd()}…`
  const start = text.lastIndexOf('\n', Math.max(0, at - max * 0.35)) + 1
  return `…${text.slice(start, Math.max(start + max, at + name.length)).trimEnd()}…`
}

const words = (path: string): string => path.replace(/[/_.-]+/g, ' ').trim()

export class FindingWriter {
  private readonly names = new Map<string, string>()

  constructor(
    readonly summary: PackSummary,
    readonly search: PackSearch,
    readonly details: Details
  ) {
    for (const n of summary.names) {
      if (n.type !== 'concept' && !this.names.has(n.id)) this.names.set(n.id, n.local ?? n.name)
    }
  }

  // "Afrit Essence", "any #c:ingots/iron (e.g. Iron Ingot)"
  name(id: string): string {
    if (id.startsWith('#')) {
      const members = this.summary.tags[id.slice(1)] ?? []
      const example = members.find((m) => !m.startsWith('#'))
      // Block tags aren't read: their name says what they hold ("any Center Sacrificial Bowl").
      return example ? `any ${id} (e.g. ${this.name(example)})` : `any ${nameFromId(id)} (${id})`
    }
    return this.names.get(id) ?? nameFromId(id)
  }

  typeName(type: string): string {
    if (VANILLA_TYPES[type]) return VANILLA_TYPES[type]
    const [ns, path] = type.split(':')
    const mod = this.search.mod(ns)
    return `${mod?.name ?? ns} ${words(path ?? '')}`.trim()
  }

  private async recipe(ref: RecipeRef): Promise<RecipeEntry | null> {
    const override = this.summary.overrides.recipes.find((r) => r.id === ref.id)
    if (override) return override
    const jar = await this.details.jar(ref.jar)
    return jar?.recipes[ref.index] ?? null
  }

  // A recipe written out for the AI.
  describeRecipe(recipe: RecipeEntry): string {
    const lines = [`${this.typeName(recipe.type)} recipe ${recipe.id}:`]
    if (recipe.pattern && recipe.key) {
      lines.push(`  grid: ${recipe.pattern.map((r) => `[${r.replace(/ /g, '·')}]`).join(' ')}`)
      lines.push(
        `  where ${Object.entries(recipe.key)
          .map(([letter, id]) => `${letter} = ${this.name(id)}`)
          .join(', ')}`
      )
    } else if (recipe.inputs.length) {
      const counts = new Map<string, number>()
      for (const id of recipe.inputs) counts.set(id, (counts.get(id) ?? 0) + 1)
      lines.push(
        `  takes: ${[...counts]
          .map(([id, n]) => `${n > 1 ? `${n}× ` : ''}${this.name(id)}`)
          .join(', ')}`
      )
    }
    if (recipe.result) {
      lines.push(
        `  makes: ${recipe.count > 1 ? `${recipe.count}× ` : ''}${this.name(recipe.result)}`
      )
    }
    const extra = recipe.extra.map((e) =>
      e
        .replace(/([a-z0-9_.-]+:[a-z0-9_./-]+)/g, (id) =>
          this.summary.multiblocks.some((m) => m.id === id)
            ? `${id} (a multiblock, below)`
            : this.name(id)
        )
        // A time the mod writes as a bare number: small models like to add seconds or ticks.
        .replace(
          /^((?:duration|time|processing ?time|cooking ?time|ticks?)[^:]*: \d+)$/i,
          '$1 (unit not given)'
        )
    )
    if (extra.length) lines.push(`  ${extra.join('; ')}`)
    if ('origin' in recipe) lines.push(`  (this pack's own recipe, from ${String(recipe.origin)})`)
    return lines.join('\n')
  }

  describeMultiblock(id: string): string | null {
    const mb = this.summary.multiblocks.find((m) => m.id === id)
    if (!mb) return null
    const blocks = Object.entries(mb.blocks)
      .sort((a, b) => b[1] - a[1])
      .map(([block, n]) => `${n}× ${this.name(block)}`)
      .join(', ')
    return `Multiblock ${id} (${mb.size} blocks wide, high and deep): ${blocks}. The guide book shows where each goes.`
  }

  private guidesAbout(ids: string[], recipeIds: string[], title: string, limit = 2): string[] {
    const out: string[] = []
    const named = nameTerms(title).join(' ')
    const about = (g: PackSummary['guides'][number]): boolean =>
      nameTerms(g.title).join(' ') === named
    const ordered = [
      ...this.summary.guides.filter(about),
      ...this.summary.guides.filter((g) => !about(g))
    ]
    for (const g of ordered) {
      if (out.length >= limit) break
      if (
        about(g) ||
        g.recipes.some((r) => recipeIds.includes(r)) ||
        g.items.some((i) => ids.includes(i))
      ) {
        out.push(`Guide book page "${g.title}" (${g.format}): ${g.text.slice(0, 900)}`)
      }
    }
    return out
  }

  links(mod: PackMod | null, wiki: WikiRef | null): ModLink[] {
    if (!mod) return []
    const out: ModLink[] = []
    const add = (label: string, url: string | undefined, kind: string): void => {
      if (url && /^https:\/\//.test(url) && !out.some((l) => l.url === url))
        out.push({ label, url, kind })
    }
    if (wiki) add(wiki.name, wiki.url, wiki.kind === 'docs' ? 'docs' : 'wiki')
    add(`${mod.name} wiki`, mod.launcher?.wiki ?? mod.links.wiki, 'wiki')
    add(
      mod.launcher?.site === 'modrinth' ? `${mod.name} on Modrinth` : `${mod.name} on CurseForge`,
      mod.launcher?.url,
      'mod page'
    )
    add(`${mod.name} homepage`, mod.links.homepage, 'mod page')
    add(`${mod.name} source`, mod.links.source, 'source')
    return out
  }

  // The pack's own file something is from (an item KubeJS adds, the pack's guide pages), or null
  // when a mod's jar has it.
  private originOf({ doc }: ModHit): Finding['origin'] | null {
    if (doc.ref < 0) return null
    const name = this.summary.names[doc.ref]
    if (['guide', 'advancement', 'multiblock', 'mechanic', 'mod'].includes(doc.kind)) {
      return doc.kind === 'guide' && this.summary.guides[doc.ref].jar < 0
        ? { from: 'guide', file: '' }
        : null
    }
    return name?.source !== undefined ? { from: name.from ?? 'lang', file: name.source } : null
  }

  private packLabel(): string {
    const { name, version } = this.summary.content
    return `the player's modpack${name ? ` ${name}` : ''}${version ? ` ${version}` : ''}`
  }

  // One of the pack's quests, short: its chapter, what comes before, its text and items.
  private describeEntry(entry: PackEntry, max: number, about = entry.title): string {
    const names = (ids: string[]): string => ids.map((id) => this.name(id)).join(', ')
    return [
      entry.group ? `Chapter: ${entry.group}.` : '',
      entry.after?.length ? `Comes after: ${entry.after.join('; ')}.` : '',
      excerpt(entry.text, about, max),
      entry.items?.length ? `Asks for: ${names(entry.items)}.` : '',
      entry.rewards?.length ? `Gives: ${names(entry.rewards)}.` : ''
    ]
      .filter(Boolean)
      .join('\n')
  }

  // What the pack's quests and characters say about a thing.
  private packSays(title: string, limit: number, except?: string): string[] {
    return this.search.mentioning(title, limit, except).map((doc) => {
      const entry = this.summary.content.entries[doc.ref]
      const what = entry.type === 'quest' ? 'quest' : entry.type === 'npc' ? 'character' : 'text'
      return `The pack's ${what} "${entry.title}": ${this.describeEntry(entry, 600, title)}`
    })
  }

  // Something the pack itself defines: a quest, an NPC, a place.
  private writeEntry(hit: ModHit): Finding {
    const entry = this.summary.content.entries[hit.doc.ref]
    const body = this.describeEntry(entry, 3_200)
    const says = this.packSays(entry.title, entry.type === 'npc' ? 3 : 2, entry.id)
    const named = entry.local && entry.local !== entry.title ? ` (${entry.local})` : ''
    const hasSteps = body.length > 60 || says.length > 0
    const parts = [
      `From ${this.packLabel()}: ${ORIGIN[entry.from]}, ${entry.source}. The pack itself defines it, not a mod.`,
      `${entry.title}${named}: ${PACK_KIND[entry.type] ?? 'something the pack names'}.`,
      body,
      ...says
    ]
    if (!hasSteps) {
      parts.push(
        "The pack's files only name this. Don't make up what it is or does: say that the pack names it, and that you found nothing more."
      )
    }
    return {
      kind: entry.type as FindingKind,
      title: entry.title,
      id: entry.id,
      mod: null,
      text: parts.filter(Boolean).join('\n'),
      hasSteps,
      changedByPack: false,
      links: [],
      origin: { from: entry.from, file: entry.source },
      match: matchOf(hit)
    }
  }

  // The facts about one hit.
  async write(hit: ModHit, wikiFor: (mod: PackMod | null) => WikiRef | null): Promise<Finding> {
    const { doc } = hit
    if (doc.pack) return this.writeEntry(hit)
    const mod = this.search.mod(doc.mod)
    const version = mod?.version ? ` ${mod.version}` : ''
    const jar = mod ? this.summary.jars[mod.jar]?.file : undefined
    const own = this.originOf(hit)
    const header = mod
      ? `From the installed mod ${mod.name}${version}${mod.loader ? ` (${mod.loader})` : ''}${jar ? `, file ${jar}` : ''}.`
      : `From ${this.packLabel()}${own ? `: ${ORIGIN[own.from]}${own.file ? `, ${own.file}` : ''}` : ''}.`
    const parts: string[] = []
    let kind: FindingKind = 'concept'
    let hasSteps = false
    let changedByPack = false
    let packsOwnWay = false
    const recipeIds: string[] = []
    const ids: string[] = [doc.id]

    const addRecipes = async (refs: RecipeRef[], label: string, max: number): Promise<void> => {
      const shown: string[] = []
      for (const ref of refs.slice(0, max)) {
        const recipe = await this.recipe(ref)
        if (!recipe) continue
        recipeIds.push(recipe.id)
        shown.push(this.describeRecipe(recipe))
        for (const id of [
          ...recipe.mentions,
          ...recipe.extra.flatMap((e) => /([a-z0-9_.-]+:[a-z0-9_./-]+)/.exec(e)?.[1] ?? [])
        ]) {
          const multiblock = this.describeMultiblock(id)
          if (multiblock && !parts.includes(multiblock) && !shown.includes(multiblock))
            shown.push(multiblock)
        }
      }
      if (shown.length) parts.push(`${label}:\n${shown.join('\n')}`)
    }

    if (
      ['item', 'block', 'entity', 'effect', 'enchantment', 'biome', 'concept'].includes(doc.kind)
    ) {
      const entry = this.summary.names[doc.ref]
      kind =
        doc.kind === 'block'
          ? 'block'
          : doc.kind === 'entity'
            ? 'entity'
            : doc.kind === 'concept'
              ? 'concept'
              : 'item'
      const article = /^[aeiou]/.test(doc.kind) ? 'an' : 'a'
      parts.push(
        `${entry?.local && entry.local !== entry.name ? `${entry.local} (${entry.name})` : doc.title}, id ${doc.id}, ${article} ${doc.kind}.${entry?.desc ? ` In-game text: ${entry.desc}` : ''}`
      )
      // How the pack itself has the player get or use it, often the only place that says so.
      const says = this.packSays(doc.title, 2)
      if (says.length) {
        parts.push(
          `What this pack says about it (goes before anything about the mod in general):\n${says.join('\n')}`
        )
        hasSteps = true
      }
      const making = recipesFor(this.summary, doc.id, 'result', 6)
      packsOwnWay = says.length > 0 && !making.length
      // Recipes that name it otherwise: a ritual's dummy item, a summoned spirit, an ingredient.
      const naming = recipesFor(this.summary, doc.id, 'any', 30).filter((r) => r.result !== doc.id)
      // A ritual names its dummy item and the spirit it summons outside its ingredients.
      const mechanics = naming.filter((r) => r.as === 'mention' && !r.type.startsWith('minecraft:'))
      if (mechanics.length) {
        kind = /ritual|summon|pentacle|altar|infus|ceremon|spell/i.test(
          `${mechanics[0].type} ${doc.title}`
        )
          ? 'ritual'
          : 'process'
        await addRecipes(
          mechanics,
          `How it is done in this pack (${this.typeName(mechanics[0].type)})`,
          2
        )
        hasSteps = true
      }
      if (making.length) {
        await addRecipes(making, 'Recipes that make it', 3)
        hasSteps = true
      }
      const uses = naming.filter((r) => !mechanics.includes(r)).slice(0, 6)
      if (uses.length) {
        parts.push(
          `Used in: ${uses.map((r) => `${r.result ? this.name(r.result) : r.id} (${this.typeName(r.type)})`).join('; ')}`
        )
      }
    } else if (doc.kind === 'mechanic') {
      kind = /ritual|summon|altar|infus|ceremon/i.test(doc.id) ? 'ritual' : 'process'
      parts.push(
        `${this.typeName(doc.id)}: a kind of recipe the mod adds (${doc.ref} in this pack).`
      )
      const examples = recipesFor(this.summary, doc.id, 'any', 3)
      await addRecipes(examples, 'Examples', 3)
      hasSteps = examples.length > 0
    } else if (doc.kind === 'guide') {
      kind = 'guide'
      const guide = this.summary.guides[doc.ref]
      parts.push(
        `Guide book page "${guide.title}" (${guide.format}, book ${guide.book}):\n${guide.text}`
      )
      hasSteps = guide.text.length > 80
      for (const r of guide.recipes.slice(0, 2)) {
        const refs = recipesFor(this.summary, r, 'any', 5).filter((x) => x.id === r)
        await addRecipes(refs, 'The recipe it shows', 1)
      }
      // The multiblock it shows, or one named like the page ("pentacles/summon_afrit" shows the
      // multiblock "occultism:summon_afrit").
      const ns = guide.id.split(':')[0]
      const named = `${ns}:${guide.id.split('/').pop()}`
      for (const m of guide.multiblocks.length ? guide.multiblocks.slice(0, 1) : [named]) {
        const text = this.describeMultiblock(m)
        if (text) parts.push(text)
      }
      ids.push(...guide.items)
    } else if (doc.kind === 'multiblock') {
      kind = 'multiblock'
      const text = this.describeMultiblock(doc.id)
      if (text) parts.push(text)
      hasSteps = Boolean(text)
      await addRecipes(recipesFor(this.summary, doc.id, 'any', 4), 'Rituals that use it', 3)
    } else if (doc.kind === 'advancement') {
      kind = 'advancement'
      const adv = this.summary.advancements[doc.ref]
      parts.push(`Advancement "${adv.title}": ${adv.desc}`)
      if (adv.icon) ids.push(adv.icon)
    } else if (doc.kind === 'mod') {
      kind = 'mod'
      const counts = new Map<string, number>()
      for (const m of this.summary.recipeLines.matchAll(
        new RegExp(`\\t(${doc.id}:[a-z0-9_/]+)\\t`, 'g')
      )) {
        counts.set(m[1], (counts.get(m[1]) ?? 0) + 1)
      }
      const kinds = [...counts]
        .filter(([type, n]) => n >= 3 && !/crafting_special/.test(type))
        .sort((a, b) => b[1] - a[1])
        .map(([type]) => this.typeName(type))
        .slice(0, 8)
      const guides = [
        ...new Set(
          this.summary.guides.filter((g) => g.book.startsWith(`${doc.id}:`)).map((g) => g.book)
        )
      ]
      parts.push(
        `${mod?.description ? `${mod.description}\n` : ''}${kinds.length ? `Its own kinds of recipe: ${kinds.join(', ')}.\n` : ''}${guides.length ? `It has an in-game guide book (${guides.join(', ')}): the player should read it in game.` : ''}`
      )
      const own = this.summary.guides.filter((g) => g.book.startsWith(`${doc.id}:`))
      const startWords = /getting.?started|introduction|intro|basics|welcome|overview|first.?steps/i
      const start =
        own.find((g) => startWords.test(g.id.split('/').pop() ?? '') || startWords.test(g.title)) ??
        own.find((g) => startWords.test(g.id))
      if (start) parts.push(`Guide book page "${start.title}": ${start.text.slice(0, 900)}`)
      hasSteps = Boolean(start)
    }

    const guides = doc.kind === 'guide' ? [] : this.guidesAbout(ids, recipeIds, doc.title)
    if (guides.length) {
      parts.push(...guides)
      hasSteps = true
    }

    if (
      ['item', 'block', 'entity', 'concept', 'ritual', 'process', 'guide', 'multiblock'].includes(
        kind
      )
    ) {
      const note = overrideNote(this.summary.overrides, {
        recipeIds,
        item: doc.kind === 'guide' ? null : doc.id
      })
      const said: string[] = []
      if (note.removed.length) said.push(`the pack removes ${note.removed.join(', ')}`)
      if (note.replaced.length)
        said.push(`the pack has its own recipe for it (shown above where it applies)`)
      if (note.added.length)
        said.push(
          `the pack's scripts add a recipe for it (${note.added.slice(0, 2).join(', ')}); its exact ingredients are in that script`
        )
      else if (note.scripted && !note.removed.length)
        said.push("the pack's recipe scripts mention it, so its recipe may differ from the mod's")
      if (said.length) {
        changedByPack = true
        parts.push(
          `This pack changes it: ${said.join('; ')}. Tell the player the recipe in their pack may differ, and to check JEI/EMI in game.`
        )
      }
    }
    if (!hasSteps) {
      parts.push(
        "The pack's files name this but don't say how to get, make or do it: that is decided in the mod's code. Don't make up steps, ingredients or numbers; say so, and point to the mod's wiki or page."
      )
    }
    return {
      kind,
      title: doc.title,
      id: doc.id,
      mod,
      text: `${header}\n${parts.join('\n')}`.trim(),
      hasSteps,
      changedByPack,
      ...(packsOwnWay ? { packsOwnWay } : {}),
      links: this.links(mod, wikiFor(mod)),
      ...(own ? { origin: own } : {}),
      match: matchOf(hit)
    }
  }
}
