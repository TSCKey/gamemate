// Reads a page's main content the way reader views do: the block with the most paragraph text and
// the fewest links wins, menus, sidebars, footers, cookie banners, ads and comment sections are
// left out, and what remains is written as text with its headings ("== Heading =="), lists and
// tables kept. The page's own metadata (JSON-LD, Open Graph, <time>) gives its title, date,
// author and canonical address. Page text is someone else's: it is only ever read as evidence.
import { find, parseHtml, textOf, walk, type HtmlElement, type HtmlNode } from './html'

export interface ExtractedPage {
  title: string
  canonicalUrl: string | null
  publishedAt: string | null
  modifiedAt: string | null
  author: string | null
  // 'article', 'news', 'blog', 'discussion', 'page'
  documentType: string
  content: string
  extractionMethod: 'json-ld' | 'readability' | 'body'
}

const DROP_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'math',
  'iframe',
  'object',
  'embed',
  'canvas',
  'nav',
  'header',
  'footer',
  'aside',
  'form',
  'button',
  'select',
  'input',
  'textarea',
  'dialog',
  'figure',
  'picture',
  'video',
  'audio',
  'img'
])
// Class or id words of page furniture rather than content.
const FURNITURE =
  /(^|[\s_-])(nav|navbar|menu|sidebar|footer|header|masthead|cookie|consent|gdpr|banner|advert|ads?|ad-slot|sponsor\w*|promo\w*|newsletter|subscribe|share|sharing|social|comments?|related|recommend\w*|breadcrumbs?|popup|modal|toolbar|pagination|tags?|author-bio|signup|login|skip)([\s_-]|$)/i
const CONTENT_HINT =
  /(^|[\s_-])(article|content|post|entry|story|main|body|text|mw-parser-output|prose)([\s_-]|$)/i
const ROLE_FURNITURE = /^(navigation|banner|contentinfo|complementary|search|dialog|alert)$/i

function isFurniture(e: HtmlElement): boolean {
  if (DROP_TAGS.has(e.tag)) return true
  if (e.attrs.hidden !== undefined || e.attrs['aria-hidden'] === 'true') return true
  if (ROLE_FURNITURE.test(e.attrs.role ?? '')) return true
  const marks = `${e.attrs.class ?? ''} ${e.attrs.id ?? ''}`
  return FURNITURE.test(marks) && !CONTENT_HINT.test(marks)
}

interface Stats {
  // All text, text inside links, and text of paragraph-like elements longer than a phrase.
  text: number
  links: number
  paragraphs: number
}

const PARAGRAPHS = new Set(['p', 'li', 'td', 'pre'])

// Every element's text measures, in one pass from the leaves up (a nested page would otherwise
// be measured again for each level, which is slow on deep pages).
function measure(root: HtmlElement): Map<HtmlElement, Stats> {
  const stats = new Map<HtmlElement, Stats>()
  const visit = (e: HtmlElement, inLink: boolean, depth: number): Stats => {
    const own: Stats = { text: 0, links: 0, paragraphs: 0 }
    if (DROP_TAGS.has(e.tag) && e.tag !== 'img') {
      stats.set(e, own)
      return own
    }
    const link = inLink || e.tag === 'a'
    for (const child of e.children) {
      if (typeof child === 'string') {
        const n = child.replace(/\s+/g, ' ').trim().length
        own.text += n
        if (link) own.links += n
      } else if (depth < 400) {
        const s = visit(child, link, depth + 1)
        own.text += s.text
        own.links += s.links
        own.paragraphs += s.paragraphs
      }
    }
    if (PARAGRAPHS.has(e.tag) && own.paragraphs === 0 && own.text > 25) own.paragraphs = own.text
    stats.set(e, own)
    return own
  }
  visit(root, false, 0)
  return stats
}

// The element most likely to be the article: much paragraph text, few links.
function mainBlock(root: HtmlElement): HtmlElement | null {
  const stats = measure(root)
  let best: { e: HtmlElement; score: number } | null = null
  for (const e of walk(root)) {
    if (!['div', 'section', 'article', 'main', 'td'].includes(e.tag) || isFurniture(e)) continue
    const s = stats.get(e)
    if (!s || s.paragraphs < 200) continue
    const text = s.paragraphs
    const density = s.links / (s.text || 1)
    const hint = CONTENT_HINT.test(`${e.attrs.class ?? ''} ${e.attrs.id ?? ''}`) ? 1.25 : 1
    const explicit = e.tag === 'article' || e.tag === 'main' || e.attrs.role === 'main'
    const own = explicit ? 1.2 : 1
    // Deeper elements win ties: the article rather than the page around it.
    const score = text * (1 - density) * hint * own
    if (!best || score > best.score * 1.05 || (score >= best.score * 0.92 && contains(best.e, e))) {
      best = { e, score }
    }
  }
  return best?.e ?? null
}

const contains = (outer: HtmlElement, inner: HtmlElement): boolean => {
  for (let p = inner.parent; p; p = p.parent) if (p === outer) return true
  return false
}

// An element as text: headings marked, lists as "- " lines, table rows with " | " between cells.
export function toText(node: HtmlNode, depth = 0): string {
  if (typeof node === 'string') return node.replace(/\s+/g, ' ')
  if (isFurniture(node) || depth > 60) return ''
  const inner = (): string => node.children.map((c) => toText(c, depth + 1)).join('')
  switch (node.tag) {
    case 'br':
      return '\n'
    case 'h1':
    case 'h2':
      return `\n\n== ${inner().trim()} ==\n`
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return `\n\n=== ${inner().trim()} ===\n`
    case 'li':
      return `\n- ${inner().trim()}`
    case 'tr':
      return `\n${node.children
        .filter(
          (c): c is HtmlElement => typeof c !== 'string' && (c.tag === 'td' || c.tag === 'th')
        )
        .map((c) => toText(c, depth + 1).trim())
        .join(' | ')}`
    case 'p':
    case 'div':
    case 'section':
    case 'blockquote':
    case 'pre':
    case 'table':
    case 'ul':
    case 'ol':
    case 'dl':
    case 'dt':
    case 'dd':
      return `\n${inner()}\n`
    default:
      return inner()
  }
}

const tidy = (text: string): string =>
  text
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

function meta(root: HtmlElement, ...names: string[]): string | null {
  for (const e of walk(root)) {
    if (e.tag !== 'meta') continue
    const key = (e.attrs.property ?? e.attrs.name ?? e.attrs.itemprop ?? '').toLowerCase()
    if (names.includes(key) && e.attrs.content) return e.attrs.content.trim()
  }
  return null
}

function isoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const text = value.trim()
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(text)
  const date = new Date(dayOnly ? `${text}T00:00:00Z` : text)
  const year = date.getUTCFullYear()
  // A date far in the past or future is a mistake in the page, not its date.
  if (Number.isNaN(date.getTime()) || year < 1995 || date.getTime() > Date.now() + 2 * 86_400_000) {
    return null
  }
  return date.toISOString()
}

interface LdArticle {
  type: string
  headline?: string
  datePublished?: string
  dateModified?: string
  author?: string
  url?: string
  body?: string
}

const ARTICLE_TYPES =
  /^(Article|NewsArticle|BlogPosting|TechArticle|Report|DiscussionForumPosting|WebPage|AnalysisNewsArticle|HowTo|FAQPage)$/

// The page's JSON-LD (schema.org) description of itself, if it has one.
export function jsonLd(root: HtmlElement): LdArticle | null {
  const found: LdArticle[] = []
  const visit = (node: unknown, depth: number): void => {
    if (depth > 6 || !node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      node.forEach((n) => visit(n, depth + 1))
      return
    }
    const o = node as Record<string, unknown>
    const types = ([] as unknown[]).concat(o['@type'] ?? []).map(String)
    const type = types.find((t) => ARTICLE_TYPES.test(t))
    if (type) {
      const author = ([] as unknown[]).concat(o.author ?? [])[0] as
        Record<string, unknown> | string | undefined
      const entity = o.mainEntityOfPage as Record<string, unknown> | string | undefined
      found.push({
        type,
        headline:
          typeof o.headline === 'string'
            ? o.headline
            : typeof o.name === 'string'
              ? o.name
              : undefined,
        datePublished: typeof o.datePublished === 'string' ? o.datePublished : undefined,
        dateModified: typeof o.dateModified === 'string' ? o.dateModified : undefined,
        author:
          typeof author === 'string'
            ? author
            : typeof author?.name === 'string'
              ? author.name
              : undefined,
        url:
          typeof o.url === 'string'
            ? o.url
            : typeof entity === 'string'
              ? entity
              : typeof entity?.['@id'] === 'string'
                ? (entity['@id'] as string)
                : undefined,
        body: typeof o.articleBody === 'string' ? o.articleBody : undefined
      })
    }
    if (o['@graph']) visit(o['@graph'], depth + 1)
  }
  for (const script of find(root, (e) => e.tag === 'script')) {
    const raw = script.children.filter((c): c is string => typeof c === 'string').join('')
    if (!raw.trim()) continue
    try {
      visit(JSON.parse(raw), 0)
    } catch {
      // Broken JSON-LD is ignored.
    }
  }
  // An article beats the page that holds it.
  return found.find((f) => f.type !== 'WebPage') ?? found[0] ?? null
}

const DOC_TYPES: Record<string, string> = {
  NewsArticle: 'news',
  AnalysisNewsArticle: 'news',
  BlogPosting: 'blog',
  DiscussionForumPosting: 'discussion',
  HowTo: 'guide',
  FAQPage: 'guide'
}

export function extractPage(html: string, pageUrl: string, maxChars = 60_000): ExtractedPage {
  const root = parseHtml(html)
  const ld = jsonLd(root)
  const canonicalLink = find(
    root,
    (e) =>
      e.tag === 'link' && /(^|\s)canonical(\s|$)/i.test(e.attrs.rel ?? '') && Boolean(e.attrs.href)
  )[0]?.attrs.href
  const canonical = resolveUrl(canonicalLink ?? meta(root, 'og:url') ?? ld?.url ?? null, pageUrl)
  const h1 = find(root, (e) => e.tag === 'h1')[0]
  const title = (
    meta(root, 'og:title') ??
    ld?.headline ??
    (h1 ? textOf(h1) : null) ??
    textOf(find(root, (e) => e.tag === 'title')[0] ?? '')
  ).trim()
  const time = find(root, (e) => e.tag === 'time' && Boolean(e.attrs.datetime))[0]?.attrs.datetime
  const publishedAt = isoDate(
    meta(root, 'article:published_time', 'datepublished', 'date', 'pubdate') ??
      ld?.datePublished ??
      time
  )
  const modifiedAt = isoDate(
    meta(root, 'article:modified_time', 'datemodified') ?? ld?.dateModified
  )
  const author = meta(root, 'author', 'article:author') ?? ld?.author ?? null
  const documentType =
    (ld && DOC_TYPES[ld.type]) ??
    (meta(root, 'og:type') === 'article' || ld?.type?.endsWith('Article') ? 'article' : 'page')

  let content = ''
  let method: ExtractedPage['extractionMethod'] = 'readability'
  const block = mainBlock(root)
  if (block) content = tidy(toText(block))
  // Some sites put the whole article in their JSON-LD; it is used when the page itself is thin.
  if (ld?.body && ld.body.length > Math.max(500, content.length)) {
    content = tidy(ld.body)
    method = 'json-ld'
  }
  if (content.length < 200) {
    const body = find(root, (e) => e.tag === 'body')[0] ?? root
    content = tidy(toText(body))
    method = 'body'
  }
  // The title is shown on its own.
  if (title && content.startsWith(`== ${title} ==`))
    content = content.slice(title.length + 6).trim()
  return {
    title: title.slice(0, 300),
    canonicalUrl: canonical,
    publishedAt,
    modifiedAt,
    author: author ? author.slice(0, 120) : null,
    documentType,
    content: content.slice(0, maxChars),
    extractionMethod: method
  }
}

function resolveUrl(value: string | null, base: string): string | null {
  if (!value) return null
  try {
    const url = new URL(value, base)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}
