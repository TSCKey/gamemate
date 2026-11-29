// GameMate's own updates (not games' patch notes): where its releases are published, comparing
// versions, and turning a release's notes into the Markdown the windows show. Used by the main
// process and the windows alike.

// The GitHub repository whose Releases GameMate updates from (electron-builder.yml → publish).
export const RELEASES_OWNER = 'TSCKey'
export const RELEASES_REPO = 'gamemate'

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

export function isVersion(version: unknown): version is string {
  return typeof version === 'string' && VERSION.test(version)
}

// Negative when a is older than b, positive when newer ('0.10.0' is newer than '0.9.1'). A
// pre-release ('0.6.0-beta.1') is older than its release. Anything that isn't a version counts
// as 0.0.0, so it is never taken for a newer one.
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): { core: number[]; pre: string } => {
    const m = VERSION.exec(v.trim())
    if (m) return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? '' }
    // Shorter forms ('1.2') still compare by their numbers.
    if (/^\d+(\.\d+)*$/.test(v.trim())) return { core: v.trim().split('.').map(Number), pre: '' }
    return { core: [0, 0, 0], pre: '' }
  }
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < Math.max(x.core.length, y.core.length); i++) {
    const d = (x.core[i] ?? 0) - (y.core[i] ?? 0)
    if (d) return d
  }
  if (x.pre === y.pre) return 0
  if (!x.pre) return 1
  if (!y.pre) return -1
  return x.pre < y.pre ? -1 : 1
}

const plain = (version: string): string => version.replace(/^v/, '')

// The version's page on GitHub, with its notes and files.
export function releasePage(version: string): string {
  return `https://github.com/${RELEASES_OWNER}/${RELEASES_REPO}/releases/tag/v${plain(version)}`
}

export function isReleasePage(url: string): boolean {
  const prefix = `https://github.com/${RELEASES_OWNER}/${RELEASES_REPO}/releases/tag/v`
  return url.startsWith(prefix) && isVersion(url.slice(prefix.length))
}

// The version's patch notes in a language, as published with it: GameMate's own file
// (src/shared/patchNotes/<version>/<language>.md) at the version's tag.
export function patchNotesUrl(version: string, language: string): string {
  const v = plain(version)
  return `https://raw.githubusercontent.com/${RELEASES_OWNER}/${RELEASES_REPO}/v${v}/src/shared/patchNotes/${v}/${language}.md`
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–'
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ''
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })
}

// A release's text as GitHub's releases feed gives it (HTML made from the release's Markdown),
// back as the Markdown GameMate shows: headings, lists, paragraphs and bold text. The install
// instructions every release ends with are left out; they aren't changes.
export function releaseHtmlToMarkdown(html: string): string {
  const inline = (s: string): string =>
    decodeEntities(
      s
        .replace(/<(strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, '**$2**')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]*>/g, '')
    )
      .replace(/\s+/g, ' ')
      .trim()
  const blocks: string[] = []
  const body = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6][^>]*>(?:(?!<\/h[1-6]>)[\s\S])*Installing[\s\S]*$/i, '')
  const BLOCK =
    /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>|<ul[^>]*>([\s\S]*?)<\/ul>|<p[^>]*>([\s\S]*?)<\/p>/gi
  for (const m of body.matchAll(BLOCK)) {
    if (m[2] !== undefined) {
      const text = inline(m[2])
      if (text) blocks.push(`## ${text}`)
    } else if (m[3] !== undefined) {
      const items = [...m[3].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
        .map((li) => inline(li[1]))
        .filter(Boolean)
      if (items.length) blocks.push(items.map((item) => `- ${item}`).join('\n'))
    } else {
      const text = inline(m[4] ?? '')
      if (text) blocks.push(text)
    }
  }
  if (!blocks.length) {
    const text = inline(body)
    if (text) blocks.push(text)
  }
  return blocks.join('\n\n')
}

// The start of a version's notes for a short notice: its headings and paragraphs in order, with
// the first `maxItems` changes. Only the notes' own text, cut short, never reworded.
export function notesExcerpt(markdown: string, maxItems = 3): { markdown: string; more: boolean } {
  const out: string[] = []
  let items = 0
  let more = false
  let heading: string | null = null
  for (const line of markdown.replace(/\r/g, '').split('\n')) {
    const text = line.trim()
    if (!text) continue
    if (/^#{1,3}\s/.test(text)) {
      heading = text
      continue
    }
    if (items >= maxItems) {
      more = true
      break
    }
    if (heading) {
      if (out.length) out.push('')
      out.push(heading)
      heading = null
    }
    const isItem = /^-\s+/.test(text)
    if (!isItem && out.length && /^-\s+/.test(out[out.length - 1])) out.push('')
    out.push(text)
    items++
  }
  return { markdown: out.join('\n'), more: more || heading !== null }
}
