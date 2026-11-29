// Finds what a question is about among everything a modpack's mods name: items, blocks,
// entities, guide-book pages, advancements, multiblocks, a mod's own kinds of recipe (rituals,
// machine processes) and the mods themselves. Term search, not item search: the question's words
// are matched to names in English and the player's language, with typos, partial words and any
// word order allowed, and weighted by how rare they are (as BM25 does). No model is involved.
import { fold, words } from '../../search/text'
import { editDistance } from '../../search/games'
import { stopWords } from '../../search/query'
import type { PackMod, PackSummary } from './packIndex'
import type { EntryType } from './types'

export interface Doc {
  kind: EntryType
  id: string
  title: string
  // The name in the player's language, when it differs.
  alt?: string
  // Index into the summary's list for this kind (names, guides, …), or -1.
  ref: number
  // The mod it belongs to (its id), '' when unknown.
  mod: string
}

export interface ModHit {
  doc: Doc
  score: number
  // Share of the question's words it matched (0-1).
  coverage: number
}

// Words that only say what the player wants to do with the thing.
const ASKING = new Set(
  fold(`how do does did what whats where which who find found get obtain make made craft crafted
    crafting crafts build built use used uses using work works working worth start started need
    needed do it its item items block blocks thing things mod mods modpack pack minecraft recipe
    recipes guide help can i wo wie was finde bekomme baue herstellen craften comment fabriquer
    trouver como hacer encontrar fazer come trovare fare`)
    .split(/\s+/)
    .filter(Boolean)
)

// A word as it is matched: folded, plural and -ing made plain ("summoning" → "summon").
export function termOf(word: string): string {
  let w = word
  if (!/^[a-z]+$/.test(w)) return w
  if (w.length > 4)
    w = w
      .replace(/ies$/, 'y')
      .replace(/(ch|sh|x|ss)es$/, '$1')
      .replace(/(?<=[^s])s$/, '')
  if (w.length > 6) w = w.replace(/ing$/, '')
  if (w.length > 5) w = w.replace(/(?<=[^e])ed$/, '')
  return w
}

// A question about making or getting something.
const MAKING =
  /\b(make|made|craft\w*|recipe|build|get|obtain|create|herstell\w*|bau\w*|fabriqu\w*|fabric\w*|fazer|fare|hacer|crear|criar)\b/i
// Names of a material's forms: "Steel Ingot", "Source Gem".
// The main form only: a dust or nugget is a step on the way to the ingot.
const MATERIAL = /\b(ingot|gem)s?\b/i

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const tokens = (text: string): string[] =>
  words(text)
    .map(termOf)
    .filter((w) => w.length > 1)

// "occultism:ritual_dummy/summon_afrit" → "ritual dummy summon afrit"
const idWords = (id: string): string =>
  id
    .replace(/^#/, '')
    .split(':')
    .pop()!
    .replace(/[/_.-]+/g, ' ')

const KIND_WEIGHT: Partial<Record<EntryType, number>> = {
  item: 1,
  block: 1,
  entity: 1,
  mechanic: 0.95,
  guide: 0.95,
  multiblock: 0.85,
  concept: 0.85,
  effect: 0.85,
  enchantment: 0.85,
  biome: 0.8,
  advancement: 0.7,
  mod: 1
}

interface Posting {
  doc: number
  field: 0 | 1 // 0 = name, 1 = text
}

export class PackSearch {
  readonly docs: Doc[] = []
  private readonly titleLength: number[] = []
  private readonly postings = new Map<string, Posting[]>()
  // Words by first letter, for typo matching.
  private readonly vocab = new Map<string, string[]>()
  private readonly modsById = new Map<string, PackMod>()
  // Mods by a word of their name ("create" → Create), for questions that mention one in passing.
  private readonly modsByWord = new Map<string, string[]>()
  readonly stop = stopWords()

  constructor(readonly summary: PackSummary) {
    for (const mod of summary.mods) if (!this.modsById.has(mod.id)) this.modsById.set(mod.id, mod)
    for (const mod of this.modsById.values()) {
      const names = tokens(mod.name)
      // Only one-word names: "Create", "Mekanism", "Botania".
      if (names.length !== 1) continue
      const list = this.modsByWord.get(names[0]) ?? []
      list.push(mod.id)
      this.modsByWord.set(names[0], list)
    }
    const modOf = (id: string, jar: number): string => {
      const ns = id.replace(/^#/, '').split(':')[0]
      if (this.modsById.has(ns)) return ns
      return summary.mods.find((m) => m.jar === jar)?.id ?? ''
    }
    summary.names.forEach((n, i) => {
      this.add(
        {
          kind: n.type,
          id: n.id,
          title: n.name,
          ...(n.local ? { alt: n.local } : {}),
          ref: i,
          mod: modOf(n.id, n.jar)
        },
        `${n.local ?? ''} ${n.type === 'concept' ? '' : idWords(n.id)}`,
        n.desc ?? ''
      )
    })
    summary.guides.forEach((g, i) => {
      this.add(
        { kind: 'guide', id: g.id, title: g.title, ref: i, mod: modOf(g.book, g.jar) },
        '',
        g.text
      )
    })
    summary.advancements.forEach((a, i) => {
      this.add(
        { kind: 'advancement', id: a.id, title: a.title, ref: i, mod: modOf(a.id, a.jar) },
        '',
        a.desc
      )
    })
    summary.multiblocks.forEach((m, i) => {
      if (m.id.includes('#')) return
      this.add(
        { kind: 'multiblock', id: m.id, title: idWords(m.id), ref: i, mod: modOf(m.id, m.jar) },
        '',
        ''
      )
    })
    for (const mod of this.modsById.values()) {
      this.add(
        { kind: 'mod', id: mod.id, title: mod.name, ref: -1, mod: mod.id },
        mod.id.replace(/_/g, ' '),
        mod.description
      )
    }
    // A mod's own kinds of recipe: "occultism:ritual" is found as "Occultism ritual".
    for (const [type, count] of recipeTypes(summary)) {
      const ns = type.split(':')[0]
      const mod = this.modsById.get(ns)
      if (!mod || count < 1) continue
      // The mod's name counts as text, not as the name: "keg in Brewin' And Chewin'" is about
      // the Keg, not every recipe kind of the mod.
      this.add(
        { kind: 'mechanic', id: type, title: idWords(type), ref: count, mod: mod.id },
        '',
        mod.name
      )
    }
    for (const list of this.vocab.values()) list.sort()
  }

  private add(doc: Doc, names: string, text: string): void {
    const index = this.docs.length
    this.docs.push(doc)
    const title = new Set([...tokens(doc.title), ...tokens(names)])
    this.titleLength.push(Math.max(1, tokens(doc.title).length))
    for (const t of title) this.post(t, index, 0)
    if (text) {
      for (const t of new Set(tokens(text))) if (!title.has(t)) this.post(t, index, 1)
    }
  }

  private post(token: string, doc: number, field: 0 | 1): void {
    let list = this.postings.get(token)
    if (!list) {
      list = []
      this.postings.set(token, list)
      const first = token[0]
      let bucket = this.vocab.get(first)
      if (!bucket) this.vocab.set(first, (bucket = []))
      bucket.push(token)
    }
    list.push({ doc, field })
  }

  // The question's topic words, without the asking words.
  queryTerms(question: string): string[] {
    // Short words in capitals are names ("ME controller", "AE2"), even when they look like "me".
    const acronyms = new Set(
      [...question.matchAll(/\b[A-Z][A-Z0-9]{1,4}\b/g)].map((m) => fold(m[0]))
    )
    return [
      ...new Set(
        words(question)
          .filter((w) => acronyms.has(w) || (!this.stop.has(w) && !ASKING.has(w)))
          .map(termOf)
          .filter((w) => w.length > 1)
      )
    ]
  }

  // Index words close to a question word: itself, longer words it starts, and small typos.
  expand(term: string): { token: string; quality: number }[] {
    const out: { token: string; quality: number }[] = []
    if (this.postings.has(term)) out.push({ token: term, quality: 1 })
    const bucket = this.vocab.get(term[0]) ?? []
    const maxTypos = term.length >= 8 ? 2 : term.length >= 4 ? 1 : 0
    for (const token of bucket) {
      if (token === term) continue
      if (term.length >= 4 && token.startsWith(term)) {
        out.push({ token, quality: 0.75 })
      } else if (token.length >= 4 && term.length - token.length <= 3 && term.startsWith(token)) {
        // A shorter word the question's word starts with ("gateway" finds "gate").
        out.push({ token, quality: 0.6 })
      } else if (maxTypos && Math.abs(token.length - term.length) <= maxTypos) {
        const d = editDistance(token, term, maxTypos)
        if (d <= maxTypos) out.push({ token, quality: d === 1 ? 0.7 : 0.5 })
      }
      if (out.length > 60) break
    }
    return out
  }

  // Mods the question names ("in Occultism", "the Create mod").
  namedMods(question: string): Set<string> {
    const named = new Set<string>()
    // Compared word by word, so "Brewin' And Chewin'" is found as "brewin and chewin".
    const folded = ` ${words(question).join(' ')} `
    for (const mod of this.modsById.values()) {
      const name = words(mod.name).join(' ')
      if (name.length < 3) continue
      const plain =
        name.split(/\s+/).length === 1 &&
        (this.stop.has(name) || ASKING.has(name) || name === 'create')
      if (plain) {
        // A mod named like a common word counts only as "<name> mod" or written with a capital.
        const asMod = new RegExp(`\\b${escape(name)}\\s+mod\\b`).test(folded)
        const capital = new RegExp(`(?<!^|[.!?]\\s)\\b${escape(mod.name)}\\b`).test(question)
        if (asMod || capital) named.add(mod.id)
      } else if (
        folded.includes(` ${name} `) ||
        folded.includes(` ${mod.id.replace(/_/g, ' ')} `)
      ) {
        named.add(mod.id)
      }
    }
    return named
  }

  search(question: string, limit = 8): ModHit[] {
    const terms = this.queryTerms(question)
    if (!terms.length) return []
    const named = this.namedMods(question)
    // Names of named mods aren't the topic ("the Afrit ritual in Occultism").
    const modWords = new Set([...named].flatMap((id) => tokens(this.modsById.get(id)?.name ?? '')))
    const topic = terms.filter((t) => !modWords.has(t))
    const asked = topic.length ? topic : terms
    // A word that is also a mod's name ("brass in create") counts a little for that mod.
    // Only alongside other words: "create" alone is the thing asked about.
    const hinted = new Set(
      named.size || asked.length < 2 ? [] : asked.flatMap((t) => this.modsByWord.get(t) ?? [])
    )
    const making = MAKING.test(question)
    const total = this.docs.length
    const acc = new Map<number, { score: number; matched: Set<number>; titleHits: number }>()
    asked.forEach((term, qi) => {
      const best = new Map<number, { s: number; title: boolean }>()
      for (const { token, quality } of this.expand(term)) {
        const list = this.postings.get(token)!
        const idf = Math.log(1 + (total - list.length + 0.5) / (list.length + 0.5))
        for (const p of list) {
          const s = idf * quality * (p.field === 0 ? 1 : 0.3)
          const prior = best.get(p.doc)
          if (!prior || s > prior.s) best.set(p.doc, { s, title: p.field === 0 })
        }
      }
      for (const [doc, { s, title }] of best) {
        let entry = acc.get(doc)
        if (!entry) acc.set(doc, (entry = { score: 0, matched: new Set(), titleHits: 0 }))
        entry.score += s
        entry.matched.add(qi)
        if (title) entry.titleHits++
      }
    })
    const hits: ModHit[] = []
    for (const [index, entry] of acc) {
      const doc = this.docs[index]
      const coverage = entry.matched.size / asked.length
      // A name made only of the question's words ("Afrit Essence") beats one that has them among
      // many others.
      const titleCover = Math.min(1, entry.titleHits / this.titleLength[index])
      let score = entry.score * (0.3 + coverage) * (1 + titleCover) * (KIND_WEIGHT[doc.kind] ?? 0.8)
      // Between equal matches, the shorter name ("Allthemodium Ingot" before "… Upgrade Template").
      score -= this.titleLength[index] * 0.01
      if (named.size) score *= named.has(doc.mod) ? 1.6 : 0.6
      else if (hinted.has(doc.mod)) score *= 1.4
      if (making) {
        // "How do I make X": the thing itself, not the mod's page or an advancement about it.
        if (doc.kind === 'mod') score *= 0.5
        if (doc.kind === 'advancement') score *= 0.6
        // "Make steel": the ingot (or gem, dust) rather than a steel barrel.
        if (MATERIAL.test(doc.title) && entry.titleHits + 1 >= this.titleLength[index])
          score *= 1.25
      }
      hits.push({ doc, score, coverage })
    }
    hits.sort((a, b) => b.score - a.score)
    // One hit per thing: an item and its block share an id.
    const seen = new Set<string>()
    const out: ModHit[] = []
    for (const hit of hits) {
      const key = `${hit.doc.kind === 'guide' || hit.doc.kind === 'mod' ? hit.doc.kind : 'thing'}|${hit.doc.id}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(hit)
      if (out.length >= limit) break
    }
    return out
  }

  mod(id: string): PackMod | null {
    return this.modsById.get(id) ?? null
  }
}

// The pack's recipe kinds and how many recipes each has.
export function recipeTypes(summary: PackSummary): Map<string, number> {
  const counts = new Map<string, number>()
  const text = summary.recipeLines
  let at = 0
  while (at < text.length) {
    const end = text.indexOf('\n', at)
    const line = text.slice(at, end < 0 ? text.length : end)
    const type = line.split('\t', 3)[2]
    if (type) counts.set(type, (counts.get(type) ?? 0) + 1)
    if (end < 0) break
    at = end + 1
  }
  return counts
}

export interface RecipeRef {
  jar: number
  index: number
  type: string
  result: string
  id: string
  // How the recipe names the id asked for: what it makes, takes, or names otherwise (a ritual's
  // dummy item, a summoned spirit, a pentacle), or the recipe's own id.
  as: 'result' | 'input' | 'mention' | 'self'
}

// Recipes that make an id (`as: 'result'`), or that name it anywhere (`as: 'any'`: as an
// ingredient, a ritual's dummy item, a summoned spirit, a pentacle).
export function recipesFor(
  summary: PackSummary,
  id: string,
  as: 'result' | 'any',
  limit = 20
): RecipeRef[] {
  const out: RecipeRef[] = []
  const text = summary.recipeLines
  let from = 0
  while (out.length < limit) {
    const at = text.indexOf(id, from)
    if (at < 0) break
    from = at + id.length
    const before = text[at - 1]
    const after = text[at + id.length]
    if (
      !(before === '\t' || before === ' ') ||
      !(after === undefined || after === ' ' || after === '\t' || after === '\n')
    ) {
      continue
    }
    const start = text.lastIndexOf('\n', at) + 1
    const endAt = text.indexOf('\n', at)
    const line = text.slice(start, endAt < 0 ? text.length : endAt)
    const [jar, index, type, result, own, inputs = '', mentions = ''] = line.split('\t')
    if (as === 'result' && result !== id) continue
    const has = (list: string): boolean => ` ${list} `.includes(` ${id} `)
    const ref: RecipeRef = {
      jar: Number(jar),
      index: Number(index),
      type,
      result,
      id: own,
      as:
        result === id
          ? 'result'
          : own === id
            ? 'self'
            : has(mentions) && !has(inputs)
              ? 'mention'
              : 'input'
    }
    if (!out.some((r) => r.id === ref.id)) out.push(ref)
    from = endAt < 0 ? text.length : endAt
  }
  return out
}
