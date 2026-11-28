// Reads a game's official news and patch notes (see officialSources.ts) into short posts with a
// title, date, version and plain text. Everything read is the site's text, not GameMate's:
// it is cleaned (sanitizeSourceText) and later shown to the AI as quoted source material only.
import { politeFetch, type PageStore } from '../net/fetcher'
import { htmlToText } from './wiki'
import { sanitizeSourceText } from '../ai/untrusted'
import type { OfficialGame, OfficialKind, OfficialSource } from './officialSources'

// Feeds are asked again after this long; articles, which rarely change, after longer.
export const FEED_FRESH_MS = 30 * 60_000
export const ARTICLE_FRESH_MS = 6 * 60 * 60_000
// How much of each post is kept, and how many posts and articles each source gives.
const MAX_POST_CHARS = 8_000
const POSTS_PER_SOURCE = 6
const ARTICLES_PER_SOURCE = 2

export interface OfficialPost {
  title: string
  url: string
  // ISO date, or null when the source gives none.
  published: string | null
  version: string | null
  kind: OfficialKind
  // The source's name, e.g. "VALORANT patch notes".
  source: string
  priority: 1 | 2 | 3
  text: string
}

export interface OfficialResult {
  posts: OfficialPost[]
  // When the newest of the texts was downloaded or confirmed current.
  fetchedAt: number
  // Some texts are older copies, because a site couldn't be reached.
  stale: boolean
  // Sources that failed (names only, for the log).
  failed: string[]
}

export interface ReadOptions {
  signal?: AbortSignal
  store?: PageStore
}

// ── Text helpers ─────────────────────────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? m
    const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''
  })
}

const cdata = (text: string): string =>
  text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, inner: string) => inner)

// An XML element's text (entities decoded, CDATA unwrapped), or '' when missing.
function tag(xml: string, name: string): string {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml)
  if (!match) return ''
  const inner = match[1]
  return /<!\[CDATA\[/.test(inner) ? cdata(inner).trim() : decodeEntities(inner).trim()
}

function attr(xml: string, name: string, attribute: string): string {
  const match = new RegExp(`<${name}\\b[^>]*\\b${attribute}="([^"]*)"`, 'i').exec(xml)
  return match ? decodeEntities(match[1]) : ''
}

function isoDate(value: string | number | undefined | null): string | null {
  if (value === undefined || value === null || value === '') return null
  // A date without a time ("November 16, 2026") is that day, wherever the player is.
  const text = typeof value === 'string' ? value.trim() : ''
  const dayOnly = text && !/\d:\d/.test(text) && !/^\d{4}-\d{2}-\d{2}$/.test(text)
  const date =
    typeof value === 'number' ? new Date(value) : new Date(dayOnly ? `${text} UTC` : text)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

// Post HTML as plain text with "== Section ==" headings. Steam posts mark headings with
// bb_h1-bb_h3 classes.
export function postText(html: string): string {
  const marked = html
    .replace(
      /<div class="bb_h([1-3])"[^>]*>([\s\S]*?)<\/div>/gi,
      (_m, level: string, inner: string) =>
        level === '3' ? `<h3>${inner}</h3>` : `<h2>${inner}</h2>`
    )
    .replace(/<(nav|header|footer|aside|form|button|svg|iframe|figure)\b[\s\S]*?<\/\1>/gi, '')
  return sanitizeSourceText(htmlToText(marked), MAX_POST_CHARS)
}

// ── Versions and patch notes ─────────────────────────────────────────────────────────────────

const PATCH_TITLE =
  /\b(patch|hotfix|update|changelog|release notes|version|v\d|balance|gameplay|snapshot|pre-release|release candidate|y\d+s\d+)\b/i

// The version a post is about, from its title: "Patch 26.23", "VALORANT Patch Notes 13.10",
// "v2.76", "7.42a Gameplay Patch", "Y11S4", "Version 20261126", "Hotfix #36".
export function versionOf(title: string): string | null {
  const season = /\bY\d+S\d+(\.\d+)*\b/i.exec(title)
  if (season) return season[0].toUpperCase()
  const dotted = /\bv?(\d+(?:\.\d+)+[a-z]?)\b/i.exec(title)
  if (dotted) return dotted[1]
  const named = /\b(?:patch|version|update|hotfix)\s*(?:notes\s*)?#?\s*(\d+[a-z]?)\b/i.exec(title)
  if (named) return named[1]
  const dashed = /\bpatch[- ](\d+)-(\d+)\b/i.exec(title)
  return dashed ? `${dashed[1]}.${dashed[2]}` : null
}

export type SectionKind = 'buffs' | 'nerfs' | 'fixes' | 'new' | 'balance' | 'other'

export interface PatchSection {
  heading: string
  kind: SectionKind
  lines: string[]
}

export interface PatchNotes {
  version: string | null
  published: string | null
  sections: PatchSection[]
}

// What kind of changes a section lists, from its heading (in the languages GameMate speaks;
// official notes are mostly English).
const SECTION_KINDS: [SectionKind, RegExp][] = [
  ['fixes', /\b(bug ?fix(es)?|fixes|fixed|known issues|correc|fehlerbehebung|bugfix|correzion)/i],
  [
    'nerfs',
    /\b(nerfs?|reductions?|abschwächung|affaiblissement|debilitamiento|enfraquecimento)\b/i
  ],
  ['buffs', /\b(buffs?|improvements?|verstärkung|amélioration|mejoras?|melhorias?|potenziament)/i],
  ['new', /\b(new|added|all-new|introducing|neu|nouveau|nuevo|novo|nuovo)\b/i],
  [
    'balance',
    /\b(balance|heroes|hero updates|agents?|champions?|legends?|weapons?|abilities|items?|maps?|gameplay|systems?|modes?)\b/i
  ]
]

function sectionKind(heading: string): SectionKind {
  return SECTION_KINDS.find(([, pattern]) => pattern.test(heading))?.[0] ?? 'other'
}

// Steam's "[ MAPS ]" and short all-caps lines are headings too.
function headingOf(line: string): string | null {
  const marked = /^=+ (.+?) =+$/.exec(line)
  if (marked) return marked[1].trim()
  const bracket = /^\\?\[\s*([^\]]{2,40}?)\s*\]$/.exec(line)
  if (bracket) return bracket[1].trim()
  if (line.length <= 40 && /^[^a-z]*[A-Z]{3}[^a-z]*$/.test(line) && !/[.:]$/.test(line)) {
    return line.trim()
  }
  return null
}

// Splits patch notes into sections (buffs, nerfs, bug fixes, …), so a question about one
// thing can be answered from the lines about it.
export function parsePatchNotes(
  title: string,
  text: string,
  published?: string | null
): PatchNotes {
  const sections: PatchSection[] = []
  let current: PatchSection = { heading: '', kind: 'other', lines: [] }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const heading = headingOf(line)
    if (heading) {
      if (current.lines.length || current.heading) sections.push(current)
      current = { heading, kind: sectionKind(heading), lines: [] }
    } else {
      current.lines.push(line.replace(/^[-•*]\s*/, ''))
    }
  }
  if (current.lines.length || current.heading) sections.push(current)
  // A heading for one hero or agent inherits the kind of the section it sits in.
  let parent: SectionKind = 'other'
  for (const section of sections) {
    if (section.kind !== 'other' && section.kind !== 'balance') parent = section.kind
    else if (section.kind === 'other' && parent !== 'other') section.kind = parent
    else if (section.kind === 'balance') parent = 'balance'
  }
  return {
    version: versionOf(title),
    published: published ?? null,
    sections: sections.filter((s) => s.lines.length)
  }
}

// ── Feeds ────────────────────────────────────────────────────────────────────────────────────

export interface FeedItem {
  title: string
  url: string
  published: string | null
  html: string
}

// The items of an RSS or Atom feed, in the feed's order.
export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi)
  return (blocks ?? []).map((block) => ({
    title: decodeEntities(tag(block, 'title')),
    url: tag(block, 'link') || attr(block, 'link', 'href') || tag(block, 'guid'),
    published: isoDate(
      tag(block, 'pubDate') ||
        tag(block, 'published') ||
        tag(block, 'updated') ||
        tag(block, 'dc:date')
    ),
    html:
      tag(block, 'content:encoded') ||
      tag(block, 'content') ||
      tag(block, 'description') ||
      tag(block, 'summary')
  }))
}

// The pages of a sitemap whose address matches, newest first.
export function parseSitemap(
  xml: string,
  match: RegExp
): { url: string; modified: string | null }[] {
  return (xml.match(/<url\b[\s\S]*?<\/url>/gi) ?? [])
    .map((block) => ({ url: tag(block, 'loc'), modified: isoDate(tag(block, 'lastmod')) }))
    .filter((page) => page.url && match.test(new URL(page.url).pathname))
    .sort((a, b) => (b.modified ?? '').localeCompare(a.modified ?? ''))
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────

function meta(html: string, name: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? []
  for (const t of tags) {
    if (new RegExp(`(property|name|itemprop)="${name}"`, 'i').test(t)) {
      const content = /\bcontent="([^"]*)"/i.exec(t)
      if (content) return decodeEntities(content[1])
    }
  }
  return ''
}

// The links on a listing page whose path matches, in page order, as full addresses.
export function articleLinks(html: string, base: string, match: RegExp): string[] {
  const links = new Set<string>()
  for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"#]+)"/gi)) {
    let url: URL
    try {
      url = new URL(decodeEntities(href), base)
    } catch {
      continue
    }
    if (url.origin === new URL(base).origin && match.test(url.pathname)) {
      links.add(url.origin + url.pathname)
    }
  }
  return [...links]
}

// Lines that end an article's text: what follows is the site, not the post.
const TRAILER =
  /^(== )?(related articles|related news|more news|recommended|share this|read more|you may also like)\b/im

// An article's title, date and main text, without the site's menus, ads and scripts.
export function extractArticle(html: string): {
  title: string
  published: string | null
  text: string
} {
  const ld = /"datePublished"\s*:\s*"([^"]+)"/.exec(html)?.[1]
  const published = isoDate(
    meta(html, 'article:published_time') ||
      ld ||
      attr(html, 'time', 'datetime') ||
      meta(html, 'date')
  )
  const title =
    meta(html, 'og:title') ||
    decodeEntities(tag(html, 'h1').replace(/<[^>]+>/g, '')) ||
    decodeEntities(tag(html, 'title'))
  const body =
    /<article\b[\s\S]*<\/article>/i.exec(html)?.[0] ??
    /<main\b[\s\S]*<\/main>/i.exec(html)?.[0] ??
    /<body\b[\s\S]*<\/body>/i.exec(html)?.[0] ??
    html
  let text = postText(body)
  const end = TRAILER.exec(text)
  if (end && end.index > 200) text = text.slice(0, end.index).trim()
  // The title is shown separately.
  if (title && text.startsWith(title)) text = text.slice(title.length).trim()
  return { title: sanitizeSourceText(title, 200), published, text }
}

// A page holding many posts (Overwatch's patch notes page): one post per entry.
export function extractEntries(
  html: string,
  method: { entry: string; title: string; date: string }
): { title: string; published: string | null; text: string; anchor: string | null }[] {
  const starts = [...html.matchAll(new RegExp(`<div\\b[^>]*class="${method.entry}\\b[^"]*"`, 'g'))]
  return starts.map((start, i) => {
    const chunk = html.slice(start.index, starts[i + 1]?.index ?? html.length)
    const textOf = (cls: string): string => {
      const match = new RegExp(`class="${cls}"[^>]*>([\\s\\S]*?)<`, 'i').exec(chunk)
      return match ? decodeEntities(match[1]).trim() : ''
    }
    const title = sanitizeSourceText(textOf(method.title), 200)
    let text = postText(chunk)
    if (title && text.startsWith(title)) text = text.slice(title.length).trim()
    // The post's own place on the page, so its link opens at it.
    const anchor = /\bid="([\w-]{1,80})"/.exec(chunk.slice(0, 600))?.[1] ?? null
    return { title, published: isoDate(textOf(method.date)), text, anchor }
  })
}

// ── Reading a source ─────────────────────────────────────────────────────────────────────────

const kindOf = (source: OfficialSource, title: string): OfficialKind =>
  source.kind === 'news' && PATCH_TITLE.test(title) ? 'patch_notes' : source.kind

function post(
  source: OfficialSource,
  item: { title: string; url: string; published: string | null; text: string }
): OfficialPost {
  return {
    title: item.title,
    url: item.url,
    published: item.published,
    version: versionOf(item.title),
    kind: kindOf(source, item.title),
    source: source.name,
    priority: source.priority,
    text: item.text
  }
}

interface MinecraftEntry {
  title: string
  version: string
  type: string
  contentPath: string
  date: string
  shortText?: string
}

async function readSource(
  source: OfficialSource,
  options: ReadOptions,
  seen: { at: number; stale: boolean }[]
): Promise<OfficialPost[]> {
  const get = async (url: string, freshMs: number, accept?: string): Promise<string> => {
    const page = await politeFetch(url, { ...options, freshMs, accept })
    seen.push({ at: page.fetchedAt, stale: page.stale })
    return page.text
  }
  const method = source.method
  switch (method.type) {
    case 'steam':
    case 'rss': {
      const url =
        method.type === 'steam'
          ? `https://store.steampowered.com/feeds/news/app/${method.appId}/`
          : method.url
      const items = parseFeed(await get(url, FEED_FRESH_MS, 'application/rss+xml, application/xml'))
      return items.slice(0, POSTS_PER_SOURCE).map((item) =>
        post(source, {
          title: sanitizeSourceText(item.title, 200),
          url: item.url,
          published: item.published,
          text: postText(item.html)
        })
      )
    }
    case 'json': {
      const data: unknown = JSON.parse(await get(method.url, FEED_FRESH_MS, 'application/json'))
      if (method.format === 'minecraft-java') return minecraftPosts(source, data, get)
      return dotaPosts(source, data)
    }
    case 'sitemap': {
      const pages = parseSitemap(await get(method.url, FEED_FRESH_MS), method.match)
      return readArticles(
        source,
        pages.map((p) => p.url),
        get,
        options.signal
      )
    }
    case 'html': {
      const links = articleLinks(await get(method.url, FEED_FRESH_MS), method.url, method.links)
      return readArticles(source, links, get, options.signal)
    }
    case 'html-entries': {
      const entries = extractEntries(await get(method.url, FEED_FRESH_MS), method)
      return entries.slice(0, POSTS_PER_SOURCE).map((entry) =>
        post(source, {
          ...entry,
          url: entry.anchor ? `${method.url}#${entry.anchor}` : method.url
        })
      )
    }
  }
}

async function readArticles(
  source: OfficialSource,
  links: string[],
  get: (url: string, freshMs: number) => Promise<string>,
  signal?: AbortSignal
): Promise<OfficialPost[]> {
  const posts: OfficialPost[] = []
  // One after another: the fetcher spaces them anyway, and the newest is read first.
  let failure: unknown = null
  for (const url of links.slice(0, ARTICLES_PER_SOURCE)) {
    try {
      const article = extractArticle(await get(url, ARTICLE_FRESH_MS))
      if (article.title || article.text) posts.push(post(source, { ...article, url }))
    } catch (error) {
      // The articles read so far still count; a stopped answer stops here.
      if (signal?.aborted) throw signal.reason
      failure = error
    }
  }
  if (!posts.length && failure) throw failure
  return posts
}

async function minecraftPosts(
  source: OfficialSource,
  data: unknown,
  get: (url: string, freshMs: number) => Promise<string>
): Promise<OfficialPost[]> {
  const entries = ((data as { entries?: MinecraftEntry[] })?.entries ?? [])
    .filter((e) => e && typeof e.title === 'string' && typeof e.contentPath === 'string')
    .sort((a, b) => b.date.localeCompare(a.date))
  // The newest release and the newest snapshot are read in full; others keep their summary.
  const newest = [entries.find((e) => e.type === 'release'), entries[0]].filter(
    (e, i, all): e is MinecraftEntry => Boolean(e) && all.indexOf(e) === i
  )
  const base = 'https://launchercontent.mojang.com/v2/'
  const posts: OfficialPost[] = []
  // The newest posts are often all snapshots: the release players have is always included.
  const listed = entries.slice(0, POSTS_PER_SOURCE - 1)
  const release = newest.find((e) => e.type === 'release')
  if (release && !listed.includes(release)) listed.push(release)
  for (const entry of listed) {
    const url = new URL(entry.contentPath, base).toString()
    let html = entry.shortText ?? ''
    if (newest.includes(entry)) {
      const full = await get(url, ARTICLE_FRESH_MS)
        .then((text) => (JSON.parse(text) as { body?: string }).body)
        .catch(() => undefined)
      if (full) html = full
    }
    posts.push({
      ...post(source, {
        title: sanitizeSourceText(entry.title, 200),
        url,
        published: isoDate(entry.date),
        text: postText(html)
      }),
      version: entry.version,
      // Snapshots are test versions, not the game most players have.
      kind: 'patch_notes'
    })
  }
  return posts
}

function dotaPosts(source: OfficialSource, data: unknown): OfficialPost[] {
  const patches = (
    (data as { patches?: { patch_name: string; patch_timestamp: number }[] })?.patches ?? []
  ).filter((p) => p && typeof p.patch_name === 'string' && /^[\w.]+$/.test(p.patch_name))
  return patches
    .slice(-POSTS_PER_SOURCE)
    .reverse()
    .map((p) => ({
      ...post(source, {
        title: `Dota 2 gameplay patch ${p.patch_name}`,
        url: `https://www.dota2.com/patches/${p.patch_name}`,
        published: isoDate(p.patch_timestamp * 1000),
        text: `Gameplay patch ${p.patch_name}. The full list of changes is on the patch's page.`
      }),
      version: p.patch_name,
      kind: 'patch_notes' as const
    }))
}

// Reads all of a game's official sources at once. A source that fails is left out; the others
// still answer. Posts come newest first.
export async function readOfficial(
  game: OfficialGame,
  options: ReadOptions = {}
): Promise<OfficialResult> {
  const seen: { at: number; stale: boolean }[] = []
  const failed: string[] = []
  const lists = await Promise.all(
    game.sources.map((source) =>
      readSource(source, options, seen).catch((error: unknown) => {
        if (options.signal?.aborted) throw options.signal.reason
        failed.push(`${source.name}: ${error instanceof Error ? error.message : 'failed'}`)
        return []
      })
    )
  )
  const posts = lists
    .flat()
    .filter((p) => p.title && p.url.startsWith('https://'))
    .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''))
  return {
    posts,
    fetchedAt: Math.max(0, ...seen.map((s) => s.at)),
    stale: seen.some((s) => s.stale),
    failed
  }
}
