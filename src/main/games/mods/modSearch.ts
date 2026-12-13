// Finds what a question is about among everything a modpack and its mods name: quests, NPCs and
// places the pack itself defines, items, blocks,
// entities, guide-book pages, advancements, multiblocks, a mod's own kinds of recipe (rituals,
// machine processes) and the mods themselves. Term search, not item search: the question's words
// are matched to names in English and the player's language, with typos, partial words and any
// word order allowed, and weighted by how rare they are (as BM25 does). No model is involved.
import { fold, guessLanguage, words } from '../../search/text'
import { matchTerm, nameTerms, termOf, type MatchHow } from '../../search/fuzzy'
import { stopWords } from '../../search/query'
import type { PackMod, PackSummary } from './packIndex'
import type { EntryType } from './types'

export { termOf }

export interface Doc {
  kind: EntryType
  id: string
  title: string
  // The name in the player's language, when it differs.
  alt?: string
  // Index into the summary's list for this kind (names, guides, …), or -1.
  ref: number
  // Defined by the pack itself: `ref` is then an index into summary.content.entries.
  pack?: boolean
  // The mod it belongs to (its id), '' when unknown.
  mod: string
}

export interface ModHit {
  doc: Doc
  score: number
  // Share of the question's words it matched (0-1).
  coverage: number
  // How many of them are in its name.
  inName: number
  // The question has exactly this name, without wrong letters and with nothing missing.
  exact: boolean
  // Its name only fits with a word of the question corrected, one the pack doesn't know.
  typo: boolean
  // Share of its name the question has (0-1).
  cover: number
  // A word of the question is only the start of a longer one in its name ("aether" in
  // "Aethermancer's Boots"): likely something else.
  loose: boolean
}

export interface PackFound {
  // Best first.
  hits: ModHit[]
  // The ones that answer the question (one, or two when both fit).
  chosen: ModHit[]
  // Names the question has that nothing in the pack is called ("zorblax").
  unknown: string[]
  // Names close to the question's, when nothing answers it.
  closest: string[]
  // What the question is about, in the player's own words ("echo of mechanist"), '' if nothing.
  topic: string
  // The name the player most likely means, when they wrote it differently ("Echo of The
  // Machinist"); null when it is the same, or not clear enough to say so.
  meant: string | null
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

// A question about making or getting something.
const MAKING =
  /\b(make|made|craft\w*|recipe|build|get|obtain|create|herstell\w*|bau\w*|fabriqu\w*|fabric\w*|fazer|fare|hacer|crear|criar)\b/i
// Names of a material's forms: "Steel Ingot", "Source Gem".
// The main form only: a dust or nugget is a step on the way to the ingot.
const MATERIAL = /\b(ingot|gem)s?\b/i

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Names with an apostrophe inside, also as players type them ("Gu'mas" → "gumas").
const APOSTROPHE = /\p{L}+(?:'\p{L}+)+/gu
const joinedNames = (text: string): string[] =>
  (fold(text).match(APOSTROPHE) ?? [])
    .map((w) => w.replace(/'s$/, ''))
    .filter((w) => w.includes("'"))
    .map((w) => termOf(w.replace(/'/g, '')))
    .filter((w) => w.length > 3)

const tokens = (text: string): string[] => [
  ...words(text)
    .map(termOf)
    .filter((w) => w.length > 1),
  ...joinedNames(text)
]

// How many words a name has that count ("Echo of The Machinist" has two).
const lengthOf = (title: string): number =>
  Math.max(1, nameTerms(title.replace(/(?<=\p{L})['’](?!s\b)(?=\p{L})/giu, '')).length)

// Kinds whose title is the thing's name, not a page or text about it.
const NAMES = new Set<EntryType>(['item', 'block', 'entity', 'npc', 'quest', 'concept', 'mod'])

// A name without the part that only says its form ("Steel Ingot" → "steel").
const plainName = (title: string): string =>
  words(title)
    .filter((w) => !/^(ingot|gem|item|block|spawn|egg|the|a|of)s?$/.test(w))
    .join(' ')
const spokenIn = (question: string, name: string): boolean =>
  name !== '' && ` ${words(question).join(' ')} `.includes(` ${name} `)

// Words that say which kind of thing is meant, rather than its name.
const KIND_WORDS: Record<string, EntryType[]> = {
  quest: ['quest', 'chapter'],
  questline: ['chapter', 'quest'],
  chapter: ['chapter'],
  npc: ['npc', 'entity']
}

// An everyday word rather than a name nobody has: what follows "how do I", or an -ing, -ed or
// -ly form. ("How do I unstuck my train" isn't about a thing called "unstuck".)
function everyday(question: string): Set<string> {
  const out = new Set<string>()
  const folded = fold(question)
  for (const m of folded.matchAll(
    /\b(?:how (?:do|can|to|does|should|would)(?: (?:i|you|we|it|the))?|can i|can you|should i|want to|need to|trying to|to) ([a-z]+)/g
  ))
    out.add(m[1])
  for (const word of words(question)) if (/(ing|ed|ly)$/.test(word)) out.add(word)
  return out
}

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
  mod: 1,
  // Characters the pack made itself are what its players ask about.
  npc: 1.4,
  quest: 0.9,
  chapter: 0.75
}

interface Posting {
  doc: number
  // 0 = name, 1 = text, 2 = its id or another name it goes by
  field: 0 | 1 | 2
}

// What a word counts for, by where it was found.
const FIELD_WEIGHT = [1, 0.3, 0.85]

export class PackSearch {
  readonly docs: Doc[] = []
  private readonly titleLength: number[] = []
  // Documents that count less than their kind says.
  private readonly weights = new Map<number, number>()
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
        n.local ?? '',
        n.desc ?? '',
        1,
        n.type === 'concept' ? '' : idWords(n.id)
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
    // What the pack itself defines.
    summary.content.entries.forEach((e, i) => {
      // Names without a text, above all from configs, only count when nothing better fits.
      const weight = e.from === 'config' ? 0.5 : e.type === 'concept' && !e.text ? 0.7 : 1
      this.add(
        {
          kind: e.type,
          id: e.id,
          title: e.title,
          ...(e.local ? { alt: e.local } : {}),
          ref: i,
          mod: '',
          pack: true
        },
        e.local ?? '',
        `${e.group ?? ''} ${e.text}`,
        weight,
        // A quest is also known by what its tasks are called.
        e.type === 'quest' ? (/^Tasks: (.*)$/m.exec(e.text)?.[1] ?? '') : ''
      )
    })
    for (const list of this.vocab.values()) list.sort()
  }

  private add(doc: Doc, names: string, text: string, weight = 1, aka = ''): void {
    const index = this.docs.length
    this.docs.push(doc)
    if (weight !== 1) this.weights.set(index, weight)
    const title = new Set([...tokens(doc.title), ...tokens(names)])
    this.titleLength.push(lengthOf(doc.title))
    for (const t of title) this.post(t, index, 0)
    const other = new Set(aka ? tokens(aka).filter((t) => !title.has(t)) : [])
    for (const t of other) this.post(t, index, 2)
    if (text) {
      for (const t of new Set(tokens(text)))
        if (!title.has(t) && !other.has(t)) this.post(t, index, 1)
    }
  }

  private post(token: string, doc: number, field: 0 | 1 | 2): void {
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
    // Names with an apostrophe count as one word when the pack has them that way.
    const joined = joinedNames(question).filter((w) => this.postings.has(w))
    const parts = new Set(
      joined.length
        ? (fold(question).match(APOSTROPHE) ?? []).flatMap((w) => w.replace(/'s$/, '').split("'"))
        : []
    )
    const all = [
      ...words(question).filter(
        (w) => acronyms.has(w) || (!this.stop.has(w) && !ASKING.has(w) && !parts.has(w))
      ),
      ...joined
    ]
      .map(termOf)
      .filter((w) => w.length > 1)
    // "The quest about …" says what kind of thing it is; alone, it is the thing asked about.
    const named = all.filter((w) => !KIND_WORDS[w])
    return [...new Set((named.length ? named : all).flatMap((w) => this.split(w)))]
  }

  // Index words close to a question word: itself, longer words it starts, words said alike, and
  // typos (more of them in longer words).
  expand(term: string): { token: string; quality: number; how: MatchHow }[] {
    const out: { token: string; quality: number; how: MatchHow }[] = []
    const known = this.postings.has(term)
    if (known) out.push({ token: term, quality: 1, how: 'exact' })
    const near = (bucket: string[]): void => {
      for (const token of bucket) {
        if (token === term) continue
        const match = matchTerm(term, token)
        if (!match) continue
        // A word the pack has is hardly ever another one misspelled.
        const quality = known && match.how === 'typo' ? match.quality * 0.5 : match.quality
        out.push({ token, quality, how: match.how })
      }
    }
    near(this.vocab.get(term[0]) ?? [])
    if (!out.length && term.length >= 5) {
      // The first letter may be the wrong one.
      for (const [first, bucket] of this.vocab) if (first !== term[0]) near(bucket)
    }
    return out.sort((a, b) => b.quality - a.quality).slice(0, 60)
  }

  // "shadowsteel" → "shadow", "steel", when the pack knows both and not the whole.
  private split(term: string): string[] {
    if (term.length < 6 || this.postings.has(term)) return [term]
    if (this.expand(term).some((e) => e.quality >= 0.7)) return [term]
    for (let i = term.length - 3; i >= 3; i--) {
      const parts = [term.slice(0, i), termOf(term.slice(i))]
      if (parts.every((p) => p.length >= 3 && this.postings.has(p))) return parts
    }
    return [term]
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
    const kinds = new Set(words(question).flatMap((w) => KIND_WORDS[termOf(w)] ?? []))
    const spoken = ` ${words(question).join(' ')} `
    const total = this.docs.length
    const acc = new Map<
      number,
      {
        score: number
        matched: Set<number>
        titleHits: number
        exactHits: number
        typo: boolean
        loose: boolean
      }
    >()
    asked.forEach((term, qi) => {
      const best = new Map<number, { s: number; title: boolean; how: MatchHow; loose: boolean }>()
      const near = this.expand(term)
      // Two words of the question may be one in the name ("quarter master").
      for (const pair of [asked[qi - 1] + term, term + asked[qi + 1]]) {
        if (this.postings.has(pair)) near.push({ token: pair, quality: 0.8, how: 'exact' })
      }
      for (const { token, quality, how } of near) {
        const list = this.postings.get(token)!
        const idf = Math.log(1 + (total - list.length + 0.5) / (list.length + 0.5))
        const loose = how === 'start' && Math.abs(token.length - term.length) > 2
        for (const p of list) {
          const s = idf * quality * FIELD_WEIGHT[p.field]
          const prior = best.get(p.doc)
          if (!prior || s > prior.s) best.set(p.doc, { s, title: p.field !== 1, how, loose })
        }
      }
      for (const [doc, { s, title, how, loose }] of best) {
        let entry = acc.get(doc)
        if (!entry) {
          entry = {
            score: 0,
            matched: new Set(),
            titleHits: 0,
            exactHits: 0,
            typo: false,
            loose: false
          }
          acc.set(doc, entry)
        }
        entry.score += s
        entry.matched.add(qi)
        if (title) entry.titleHits++
        if (title && how === 'exact') entry.exactHits++
        if (title && loose) entry.loose = true
        if (title && how === 'typo' && term.length >= 5 && !this.postings.has(term))
          entry.typo = true
      }
    })
    const hits: ModHit[] = []
    for (const [index, entry] of acc) {
      const doc = this.docs[index]
      const coverage = entry.matched.size / asked.length
      // The question has the whole name, word for word ("what does the player upgrade do").
      const name = words(doc.title)
      const whole = name.length > 1 && spoken.includes(` ${name.join(' ')} `)
      // A name made only of the question's words ("Afrit Essence") beats one that has them among
      // many others.
      const titleCover = whole ? 1 : Math.min(1, entry.titleHits / this.titleLength[index])
      let score = entry.score * (0.3 + coverage) * (1 + titleCover) * (KIND_WEIGHT[doc.kind] ?? 0.8)
      score *= this.weights.get(index) ?? 1
      if (kinds.has(doc.kind)) score *= 1.4
      if (whole) score *= 1.35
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
      hits.push({
        doc,
        score,
        coverage,
        inName: entry.titleHits,
        exact:
          whole ||
          (coverage === 1 &&
            entry.exactHits === asked.length &&
            entry.exactHits >= this.titleLength[index]),
        typo: entry.typo,
        cover: titleCover,
        loose: entry.loose
      })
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

  // What answers a question, and what doesn't: a name nothing in the pack has isn't replaced by
  // the nearest thing that shares a word with it ("Echo of Zorblax" isn't about an echo shard).
  find(question: string): PackFound {
    const hits = this.search(question, 6)
    const usual = everyday(question)
    // Only in English: a question in another language is full of words the pack doesn't have.
    const unknown =
      guessLanguage(question) === 'en'
        ? words(question).filter(
            (w) =>
              w.length >= 4 &&
              !usual.has(w) &&
              this.queryTerms(w).length > 0 &&
              this.queryTerms(w).every((t) => !KIND_WORDS[t] && !this.expand(t).length)
          )
        : []
    const fits = hits.filter((h) => h.coverage >= 0.5 && (!unknown.length || h.inName >= 2))
    const chosen = fits.slice(0, 1)
    // A second one only when it is nearly as good and about something else.
    const second = fits[1]
    if (second && second.score > fits[0].score * 0.8 && second.doc.kind !== fits[0].doc.kind) {
      chosen.push(second)
    }
    const closest = chosen.length
      ? []
      : [
          ...new Set(
            hits
              .filter((h) => h.inName > 0)
              // "◆ Echo" → "Echo"
              .map((h) => h.doc.title.replace(/^[^\p{L}\p{N}]+/u, ''))
          )
        ].slice(0, 3)
    return {
      hits,
      chosen,
      unknown,
      closest,
      topic: this.topicOf(question),
      meant: chosen.length ? this.meant(question, chosen[0]) : null
    }
  }

  private meant(
    question: string,
    { doc, exact, typo, cover, coverage, inName, loose }: ModHit
  ): string | null {
    if (exact || loose || cover < 0.5 || coverage < 0.75) return null
    // A guide page or a mod's recipe kind is about the subject; only a misspelling is worth saying.
    const named = NAMES.has(doc.kind)
    const terms = this.queryTerms(question).length
    // All of the question's words are in the name and some of the name is missing ("machinist").
    const part =
      named && inName === terms && coverage === 1 && !spokenIn(question, plainName(doc.title))
    return typo || part ? doc.title.trim() : null
  }

  // The part of the question that names the thing: from its first topic word to its last.
  private topicOf(question: string): string {
    const found = [...question.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu)].filter(
      (m) => this.queryTerms(m[0]).length > 0 && !KIND_WORDS[termOf(fold(m[0]))]
    )
    if (!found.length) return ''
    const last = found[found.length - 1]
    return question.slice(found[0].index, last.index + last[0].length).slice(0, 80)
  }

  // The pack's own quests and characters whose text names a thing ("Shadow Steel"), those named
  // after it first.
  mentioning(title: string, limit: number, except?: string): Doc[] {
    const terms = [...new Set(nameTerms(title))]
    const lists = terms.map((t) => this.postings.get(t) ?? [])
    if (!terms.length || lists.some((l) => !l.length)) return []
    // A name as common as "Weapons" says nothing.
    const shortest = lists.reduce((a, b) => (b.length < a.length ? b : a))
    if (terms.length === 1 && shortest.length > 60) return []
    const phrase = ` ${nameTerms(title).join(' ')} `
    const has = (text: string): boolean => ` ${nameTerms(text).join(' ')} `.includes(phrase)
    const found: { doc: Doc; inTitle: boolean }[] = []
    for (const { doc: index } of shortest) {
      const doc = this.docs[index]
      if (!doc.pack || doc.kind === 'chapter' || doc.id === except) continue
      const entry = this.summary.content.entries[doc.ref]
      if (!entry.text) continue
      const inTitle = has(entry.title)
      if (inTitle || has(entry.text)) found.push({ doc, inTitle })
      if (found.length > 40) break
    }
    return found
      .sort((a, b) => Number(b.inTitle) - Number(a.inTitle))
      .slice(0, limit)
      .map((f) => f.doc)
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
