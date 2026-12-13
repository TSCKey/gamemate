// GameMate's own page reader: given the address of a public page (a search result, a link), it
// reads the page and returns its main text with title, date and source, ready to be cut into
// sections. Only sites reviewed in sitePolicy.ts are read, only pages their robots.txt allows,
// only over HTTPS to public addresses, following only redirects that pass the same checks. A
// site that refuses (403), asks GameMate to slow down (429) or blocks the page isn't asked again
// for a while. No intermediary service is used: the publisher's address stays the citation.
// Independent of the search engine, so other search providers can feed it later.
import { BoundedCache } from '../../shared/boundedCache'
import { FetchError, politeFetch, type PageStore } from '../net/fetcher'
import { UnsafeUrlError, type Resolver } from '../net/safeUrl'
import { htmlToText, queryWiki } from '../games/wiki'
import { parseFeed, postText } from '../games/official'
import { canonicalUrl } from '../search/rank'
import { sanitizeSourceText } from '../ai/untrusted'
import { extractPage } from './extract'
import { policyFor, type Strategy } from './sitePolicy'

export interface ReadPage {
  title: string
  url: string
  canonicalUrl: string
  sourceDomain: string
  publishedAt: string | null
  game: string | null
  documentType: string
  content: string
  sections: { heading: string; text: string }[]
  extractionMethod: 'readability' | 'json-ld' | 'body' | 'mediawiki' | 'feed' | 'steam-news'
}

export class PageRefused extends Error {
  constructor(
    message: string,
    // 'policy': the site isn't reviewed for reading; 'blocked': robots.txt, 401/403/429 or an
    // unsafe address; 'unsupported': not an article (PDF, image); 'failed': anything else.
    readonly reason: 'policy' | 'blocked' | 'unsupported' | 'failed'
  ) {
    super(message)
  }
}

export interface ReadOptions {
  signal?: AbortSignal
  game?: string
  store?: PageStore
  resolve?: Resolver
  // At most this much of the page's text is kept.
  maxChars?: number
}

const MAX_CHARS = 40_000
const READ_FRESH_MS = 6 * 60 * 60_000
// What was read, by canonical address; and addresses not to ask again for a while.
const pages = new BoundedCache<ReadPage>(80, READ_FRESH_MS, {
  maxSize: 2_000_000,
  sizeOf: (p) => p.content.length
})
const refused = new BoundedCache<PageRefused>(300, 6 * 60 * 60_000)
const slowHosts = new BoundedCache<true>(100, 30 * 60_000)

export function resetPageReader(): void {
  pages.clear()
  refused.clear()
  slowHosts.clear()
}

// "== Heading ==" sections of a page's text, for picking the parts about the question.
export function sections(text: string): { heading: string; text: string }[] {
  const out: { heading: string; text: string }[] = []
  let heading = ''
  let lines: string[] = []
  const push = (): void => {
    const body = lines.join('\n').trim()
    if (body) out.push({ heading, text: body })
  }
  for (const line of text.split('\n')) {
    const m = /^={2,3} (.+?) ={2,3}$/.exec(line.trim())
    if (m) {
      push()
      heading = m[1]
      lines = []
    } else {
      lines.push(line)
    }
  }
  push()
  return out
}

// A MediaWiki page through its API: "https://x.fandom.com/wiki/Title" → x.fandom.com/api.php.
export function wikiApiFor(url: URL): { api: string; title: string } | null {
  const path = decodeURIComponent(url.pathname)
  const m =
    /^(\/[a-z-]{2,5})?\/wiki\/(.+)$/.exec(path) ??
    (url.hostname === 'minecraft.wiki' ? /^()\/w\/(.+)$/.exec(path) : null) ??
    (url.hostname === 'ftbwiki.org' ? /^()\/(.+)$/.exec(path) : null)
  const title = url.searchParams.get('title') ?? m?.[2]
  if (!title || /^(Special|File|User|Talk|Category|Template):/i.test(title)) return null
  const prefix = m?.[1] ?? ''
  return { api: `${url.origin}${prefix}/api.php`, title: title.replace(/_/g, ' ') }
}

async function readMediaWiki(
  url: URL,
  options: ReadOptions
): Promise<Omit<ReadPage, 'sections' | 'game'>> {
  const target = wikiApiFor(url)
  if (!target) throw new PageRefused('not a wiki article', 'unsupported')
  const parsed = await queryWiki<{ parse?: { title: string; text: string } }>(
    target.api,
    { action: 'parse', page: target.title, prop: 'text', redirects: '1', disablelimitreport: '1' },
    options.signal
  )
  if (!parsed.parse?.text) throw new PageRefused('the wiki has no such page', 'failed')
  return {
    title: parsed.parse.title,
    url: url.toString(),
    canonicalUrl: canonicalUrl(url.toString()),
    sourceDomain: url.hostname,
    publishedAt: null,
    documentType: 'wiki',
    content: htmlToText(parsed.parse.text),
    extractionMethod: 'mediawiki'
  }
}

// A Steam news post (a page built by scripts) from the app's announcements feed.
async function readSteamNews(
  url: URL,
  options: ReadOptions
): Promise<Omit<ReadPage, 'sections' | 'game'>> {
  const app = /\/news\/app\/(\d+)/.exec(url.pathname)?.[1]
  if (!app) throw new PageRefused('not a Steam news post', 'unsupported')
  const feed = await politeFetch(`https://store.steampowered.com/feeds/news/app/${app}/`, {
    signal: options.signal,
    store: options.store,
    freshMs: 30 * 60_000,
    accept: 'application/rss+xml, application/xml'
  })
  const id = /\/view\/(\d+)/.exec(url.pathname)?.[1]
  const items = parseFeed(feed.text)
  const item =
    (id ? items.find((i) => i.url.includes(id)) : undefined) ?? (id ? undefined : items[0])
  if (!item) throw new PageRefused('the post is no longer in the feed', 'failed')
  return {
    title: item.title,
    url: item.url || url.toString(),
    canonicalUrl: canonicalUrl(item.url || url.toString()),
    sourceDomain: url.hostname,
    publishedAt: item.published,
    documentType: 'news',
    content: postText(item.html),
    extractionMethod: 'steam-news'
  }
}

async function readHtml(
  url: URL,
  options: ReadOptions
): Promise<Omit<ReadPage, 'sections' | 'game'>> {
  const fetched = await politeFetch(url.toString(), {
    signal: options.signal,
    store: options.store,
    guard: true,
    resolve: options.resolve,
    // A refused or slow site isn't asked twice in a row.
    retries: 0,
    freshMs: READ_FRESH_MS,
    accept: 'text/html, application/xhtml+xml, application/rss+xml, application/atom+xml;q=0.9',
    maxBytes: 3_000_000
  })
  const head = fetched.text.slice(0, 2_000).trimStart()
  if (/^%PDF-/.test(head)) {
    throw new PageRefused('PDF files are not read yet', 'unsupported')
  }
  // A feed: its newest posts as the page.
  if (/^<\?xml|^<(rss|feed)\b/i.test(head)) {
    const items = parseFeed(fetched.text).slice(0, 5)
    return {
      title: items[0]?.title ?? url.hostname,
      url: fetched.url,
      canonicalUrl: canonicalUrl(fetched.url),
      sourceDomain: new URL(fetched.url).hostname,
      publishedAt: items[0]?.published ?? null,
      documentType: 'feed',
      content: items.map((i) => `== ${i.title} ==\n${postText(i.html)}`).join('\n\n'),
      extractionMethod: 'feed'
    }
  }
  if (!/<(html|body|head|p|div)\b/i.test(fetched.text.slice(0, 50_000))) {
    throw new PageRefused('not a web page', 'unsupported')
  }
  const page = extractPage(fetched.text, fetched.url)
  const canonical = sameSite(page.canonicalUrl, fetched.url) ?? fetched.url
  return {
    title: page.title || url.hostname,
    url: fetched.url,
    canonicalUrl: canonicalUrl(canonical),
    sourceDomain: new URL(fetched.url).hostname,
    publishedAt: page.publishedAt ?? page.modifiedAt,
    documentType: page.documentType,
    content: page.content,
    extractionMethod: page.extractionMethod
  }
}

// A canonical address on another site isn't trusted: a page can't claim to be someone else's.
function sameSite(candidate: string | null, page: string): string | null {
  if (!candidate) return null
  try {
    const a = new URL(candidate).hostname.split('.').slice(-2).join('.')
    const b = new URL(page).hostname.split('.').slice(-2).join('.')
    return a === b ? candidate : null
  } catch {
    return null
  }
}

const READERS: Record<
  Strategy,
  (url: URL, options: ReadOptions) => Promise<Omit<ReadPage, 'sections' | 'game'>>
> = {
  mediawiki: readMediaWiki,
  'steam-news': readSteamNews,
  page: readHtml
}

// Reads one page. Throws PageRefused when it may not or can't be read.
export async function readPage(raw: string, options: ReadOptions = {}): Promise<ReadPage> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new PageRefused('not a web address', 'blocked')
  }
  if (url.protocol !== 'https:') throw new PageRefused('only https pages are read', 'blocked')
  const key = canonicalUrl(url.toString())
  const saved = pages.get(key)
  if (saved) return saved
  const before = refused.get(key)
  if (before) throw before
  if (slowHosts.get(url.hostname))
    throw new PageRefused(`${url.hostname} asked GameMate to wait`, 'blocked')
  const policy = policyFor(url.toString())
  if (policy.access !== 'read') {
    throw new PageRefused(`${url.hostname} isn't reviewed for reading (${policy.note})`, 'policy')
  }
  let read: Omit<ReadPage, 'sections' | 'game'>
  try {
    read = await READERS[policy.strategy](url, options)
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason
    const refusal = asRefusal(error)
    if (refusal.reason !== 'failed') refused.set(key, refusal)
    if (error instanceof FetchError && error.status === 429) slowHosts.set(url.hostname, true)
    throw refusal
  }
  const content = sanitizeSourceText(read.content, options.maxChars ?? MAX_CHARS)
  const page: ReadPage = {
    ...read,
    title: sanitizeSourceText(read.title, 300),
    content,
    game: options.game ?? null,
    sections: sections(content)
  }
  pages.set(key, page)
  if (page.canonicalUrl !== key) pages.set(page.canonicalUrl, page)
  return page
}

function asRefusal(error: unknown): PageRefused {
  if (error instanceof PageRefused) return error
  if (error instanceof UnsafeUrlError) return new PageRefused(error.message, 'blocked')
  if (error instanceof FetchError) {
    const blocked =
      /robots\.txt/.test(error.message) ||
      error.status === 401 ||
      error.status === 403 ||
      error.status === 429 ||
      error.status === 451
    return new PageRefused(error.message, blocked ? 'blocked' : 'failed')
  }
  return new PageRefused(error instanceof Error ? error.message : String(error), 'failed')
}
