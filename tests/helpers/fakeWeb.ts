// A stand-in for the web, built from saved game pages (scripts/search-bench/fixtures/games): it
// answers like a MediaWiki API, Steam's and other RSS feeds, Mojang's patch-note JSON and the
// patch-note pages GameMate reads, so search can be tested and measured without a network.
// Everything it serves comes from the fixture files; nothing is fetched.
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'

export interface CorpusPage {
  title: string
  redirects?: string[]
  text: string[]
}

export interface CorpusPost {
  id: string
  title: string
  published: string
  text: string[]
  // Minecraft: version, whether it is a release, and the short summary the feed lists.
  version?: string
  release?: boolean
  summary?: string
  // Listing pages: the article's address; one page of entries: the entry's anchor.
  slug?: string
  anchor?: string
}

export type CorpusFeed =
  | { type: 'steam'; appId: number; posts: CorpusPost[] }
  | { type: 'rss'; url: string; posts: CorpusPost[] }
  | { type: 'minecraft-java'; url: string; posts: CorpusPost[] }
  | { type: 'listing'; url: string; articleBase: string; posts: CorpusPost[] }
  | { type: 'entries'; url: string; posts: CorpusPost[] }

export interface CorpusGame {
  key: string
  name: string
  // 'synthetic' (written for the tests) or 'captured' (saved from the real site).
  origin: 'synthetic' | 'captured'
  // GameMate's id for the game when the player has it; null for a game only named in questions.
  saved: { id: string; launcher?: string } | null
  wiki: {
    site: { name: string; api: string; articlePath: string; license: string }
    // Found by the game's name on Fandom or wiki.gg (games the player doesn't have).
    discoverable?: boolean
    pages: CorpusPage[]
  } | null
  feeds: CorpusFeed[]
}

const CORPUS_DIR = join(__dirname, '..', '..', 'scripts', 'search-bench', 'fixtures', 'games')

export function loadCorpus(dir = CORPUS_DIR): CorpusGame[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as CorpusGame)
}

const escapeXml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// "== Heading ==" lines as headings, the rest as paragraphs.
export function linesToHtml(lines: string[]): string {
  return lines
    .map((line) => {
      const h3 = /^=== (.+) ===$/.exec(line)
      if (h3) return `<h3>${escapeXml(h3[1])}</h3>`
      const h2 = /^== (.+) ==$/.exec(line)
      if (h2) return `<h2>${escapeXml(h2[1])}</h2>`
      return `<p>${escapeXml(line)}</p>`
    })
    .join('\n')
}

const byDate = (posts: CorpusPost[]): CorpusPost[] =>
  [...posts].sort((a, b) => b.published.localeCompare(a.published))

const steamFeedUrl = (appId: number): string =>
  `https://store.steampowered.com/feeds/news/app/${appId}/`

// Each post's address, the way GameMate's readers report it.
export function postUrl(feed: CorpusFeed, post: CorpusPost): string {
  switch (feed.type) {
    case 'steam':
      return `https://store.steampowered.com/news/app/${feed.appId}/view/${post.id.replace(/[^\w.-]/g, '-')}`
    case 'rss':
      return `${new URL(feed.url).origin}/blog/${post.id}`
    case 'minecraft-java':
      return `https://launchercontent.mojang.com/v2/${post.id}.json`
    case 'listing':
      return `${feed.articleBase}${post.slug}/`
    case 'entries':
      return `${feed.url}#${post.anchor}`
  }
}

export const pageUrl = (articlePath: string, title: string): string =>
  articlePath.replace('$1', encodeURIComponent(title.replace(/ /g, '_')))

// Every fixture page's address, with its id ("minecraft:wiki:Diamond", "valorant:official:11.10").
export function corpusIds(corpus: CorpusGame[]): Map<string, string> {
  const ids = new Map<string, string>()
  for (const game of corpus) {
    for (const page of game.wiki?.pages ?? []) {
      ids.set(pageUrl(game.wiki!.site.articlePath, page.title), `${game.key}:wiki:${page.title}`)
    }
    for (const feed of game.feeds) {
      for (const post of feed.posts) ids.set(postUrl(feed, post), `${game.key}:official:${post.id}`)
    }
  }
  return ids
}

function rss(
  title: string,
  items: { title: string; link: string; date: string; html: string }[]
): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0"><channel>',
    `<title>${escapeXml(title)}</title>`,
    ...items.map(
      (i) =>
        `<item><title>${escapeXml(i.title)}</title><link>${i.link}</link><pubDate>${new Date(i.date).toUTCString()}</pubDate><description><![CDATA[${i.html}]]></description></item>`
    ),
    '</channel></rss>'
  ].join('\n')
}

const longDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC'
  })

interface Route {
  status?: number
  type: string
  body: string
}

// The wiki pages of one fixture wiki, with MediaWiki's ways to find them.
class FakeWiki {
  private readonly pages = new Map<string, CorpusPage>()
  private readonly redirects = new Map<string, string>()

  constructor(readonly game: CorpusGame) {
    for (const page of game.wiki!.pages) {
      this.pages.set(page.title, page)
      for (const from of page.redirects ?? []) this.redirects.set(from, page.title)
    }
  }

  // MediaWiki capitalises the first letter of a title.
  private normal(title: string): string {
    const t = title.replace(/_/g, ' ').trim()
    return t.charAt(0).toUpperCase() + t.slice(1)
  }

  private textOf(page: CorpusPage): string {
    return [page.text[0], ...page.text.slice(1)].join('\n')
  }

  private words(text: string): string[] {
    return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) =>
      w.length > 3 ? w.replace(/s$/, '') : w
    )
  }

  // Full-text search as MediaWiki does it: every word of the query must be on the page; pages
  // with the words in their title come first.
  private search(query: string, limit: number): string[] {
    const wanted = [...new Set(this.words(query))]
    if (!wanted.length) return []
    return [...this.pages.values()]
      .map((page) => {
        const title = new Set(this.words(page.title))
        const body = this.words(`${page.title} ${this.textOf(page)}`)
        const all = new Set(body)
        if (!wanted.every((w) => all.has(w))) return null
        const inTitle = wanted.filter((w) => title.has(w)).length
        const hits = body.filter((w) => wanted.includes(w)).length
        return { title: page.title, rank: inTitle * 100 + hits }
      })
      .filter((r): r is { title: string; rank: number } => r !== null)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, limit)
      .map((r) => r.title)
  }

  answer(params: URLSearchParams): unknown {
    const site = this.game.wiki!.site
    if (params.get('meta') === 'siteinfo') {
      const origin = new URL(site.api).origin
      return {
        query: {
          general: {
            sitename: site.name,
            server: origin,
            articlepath: new URL(site.articlePath).pathname,
            scriptpath: ''
          },
          statistics: { articles: this.pages.size, activeusers: 50 },
          rightsinfo: { text: site.license }
        }
      }
    }
    if (params.get('list') === 'search') {
      const limit = Number(params.get('srlimit') ?? 5)
      return {
        query: {
          search: this.search(params.get('srsearch') ?? '', limit).map((title) => ({ title }))
        }
      }
    }
    if (params.get('action') === 'opensearch') {
      const prefix = (params.get('search') ?? '').toLowerCase()
      return [
        prefix,
        [...this.pages.keys()].filter((t) => t.toLowerCase().startsWith(prefix)).slice(0, 5)
      ]
    }
    if (params.get('action') === 'parse') {
      const title = this.resolve(params.get('page') ?? '')
      const page = title ? this.pages.get(title) : undefined
      return page
        ? { parse: { title: page.title, text: linesToHtml(page.text) } }
        : { error: { code: 'missingtitle' } }
    }
    const titles = (params.get('titles') ?? '').split('|').filter(Boolean)
    const normalized: { from: string; to: string }[] = []
    const redirects: { from: string; to: string }[] = []
    const pages: { title: string; missing?: boolean; extract?: string }[] = []
    for (const asked of titles) {
      const normal = this.normal(asked)
      if (normal !== asked) normalized.push({ from: asked, to: normal })
      const target = this.pages.has(normal) ? normal : this.redirects.get(normal)
      if (target && target !== normal) redirects.push({ from: normal, to: target })
      const title = target ?? normal
      if (pages.some((p) => p.title === title)) continue
      const page = this.pages.get(title)
      if (!page) pages.push({ title, missing: true })
      else if (params.get('prop') === 'extracts') pages.push({ title, extract: this.textOf(page) })
      else if (params.get('prop')) pages.push({ title })
      else pages.push({ title })
    }
    return { query: { normalized, redirects, pages } }
  }

  private resolve(title: string): string | undefined {
    const normal = this.normal(title)
    return this.pages.has(normal) ? normal : this.redirects.get(normal)
  }
}

export interface FakeWebOptions {
  // Waited before each answer, as a round trip to the site would take.
  latencyMs?: number
  // No site can be reached.
  offline?: boolean
  // Sites that can't be reached (by host).
  down?: (host: string) => boolean
}

export interface FakeWeb {
  fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
  // Every address asked for, in order.
  requests: string[]
}

export function fakeWeb(corpus: CorpusGame[], options: FakeWebOptions = {}): FakeWeb {
  const routes = new Map<string, Route>()
  const wikis = new Map<string, FakeWiki>()
  const json = (data: unknown): Route => ({ type: 'application/json', body: JSON.stringify(data) })
  const html = (body: string): Route => ({ type: 'text/html', body })
  for (const game of corpus) {
    if (game.wiki) wikis.set(game.wiki.site.api, new FakeWiki(game))
    for (const feed of game.feeds) {
      const posts = byDate(feed.posts)
      switch (feed.type) {
        case 'steam':
        case 'rss':
          routes.set(feed.type === 'steam' ? steamFeedUrl(feed.appId) : feed.url, {
            type: 'application/rss+xml',
            body: rss(
              game.name,
              posts.map((p) => ({
                title: p.title,
                link: postUrl(feed, p),
                date: p.published,
                html: linesToHtml(p.text)
              }))
            )
          })
          break
        case 'minecraft-java':
          routes.set(
            feed.url,
            json({
              version: 1,
              entries: posts.map((p) => ({
                title: p.title,
                version: p.version ?? p.id,
                type: p.release ? 'release' : 'snapshot',
                contentPath: `${p.id}.json`,
                date: p.published,
                shortText: p.summary ?? ''
              }))
            })
          )
          for (const p of posts) routes.set(postUrl(feed, p), json({ body: linesToHtml(p.text) }))
          break
        case 'listing': {
          const origin = new URL(feed.url).origin
          routes.set(
            feed.url,
            html(
              `<html><body><nav><a href="/en-us/">Home</a></nav><main>${posts
                .map(
                  (p) =>
                    `<a href="${postUrl(feed, p).slice(origin.length)}">${escapeXml(p.title)}</a>`
                )
                .join('\n')}</main></body></html>`
            )
          )
          for (const p of posts) {
            routes.set(
              postUrl(feed, p),
              html(
                `<html><head><title>${escapeXml(p.title)}</title><meta property="og:title" content="${escapeXml(p.title)}"><meta property="article:published_time" content="${p.published}"></head><body><nav>Menu</nav><article><h1>${escapeXml(p.title)}</h1>${linesToHtml(p.text)}</article><footer>Related articles</footer></body></html>`
              )
            )
          }
          break
        }
        case 'entries':
          routes.set(
            feed.url,
            html(
              `<html><body><main>${posts
                .map(
                  (p) =>
                    `<div class="PatchNotes-patch" id="${p.anchor}"><h3 class="PatchNotes-patchTitle">${escapeXml(p.title)}</h3><div class="PatchNotes-date">${longDate(p.published)}</div>${linesToHtml(p.text)}</div>`
                )
                .join('\n')}</main></body></html>`
            )
          )
          break
      }
    }
  }

  const requests: string[] = []
  // GameMate's own engine on this PC (a benchmark's model) is reached for real.
  const real = globalThis.fetch
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (new URL(url).hostname === '127.0.0.1') return real(input, init)
    requests.push(url)
    const signal = init?.signal ?? undefined
    if (signal?.aborted) throw signal.reason
    if (options.latencyMs) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, options.latencyMs)
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer)
            reject(signal.reason)
          },
          { once: true }
        )
      })
    }
    const target = new URL(url)
    if (options.offline || options.down?.(target.host)) throw new TypeError('fetch failed')
    if (target.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n')
    const wiki = wikis.get(`${target.origin}${target.pathname}`)
    if (wiki) return Response.json(wiki.answer(target.searchParams))
    const route = routes.get(url)
    if (route)
      return new Response(route.body, {
        status: route.status ?? 200,
        headers: { 'content-type': route.type }
      })
    return new Response('not found', { status: 404 })
  }
  return { fetch, requests }
}
