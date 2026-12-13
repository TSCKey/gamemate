// A small, forgiving HTML parser: enough structure (elements, attributes, text) to find a page's
// main article and read it as text. Nothing in the page runs: scripts and styles are dropped as
// text, and no URL in it is ever loaded. Real pages are often broken; unclosed and stray tags
// are tolerated rather than refused.

export interface HtmlElement {
  tag: string
  attrs: Record<string, string>
  children: HtmlNode[]
  parent: HtmlElement | null
}
export type HtmlNode = HtmlElement | string

const VOID = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' ')
)
// Elements whose content is raw text, not HTML.
const RAW = new Set(['script', 'style', 'noscript', 'textarea', 'template', 'svg', 'math'])
// Closing one of these closes an open <p> or <li> inside it.
const AUTO_CLOSE: Record<string, string[]> = {
  p: ['p'],
  li: ['li'],
  dt: ['dt', 'dd'],
  dd: ['dt', 'dd'],
  tr: ['tr'],
  td: ['td', 'th'],
  th: ['td', 'th'],
  option: ['option']
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  middot: '·',
  bull: '•'
}

export function decode(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? m
    const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''
  })
}

function parseAttrs(text: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const m of text.matchAll(
    /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  )) {
    const name = m[1].toLowerCase()
    if (!(name in attrs)) attrs[name] = decode(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return attrs
}

// The page as a tree. Bounded: at most maxNodes elements are kept.
export function parseHtml(html: string, maxNodes = 60_000): HtmlElement {
  const root: HtmlElement = { tag: '#root', attrs: {}, children: [], parent: null }
  let current = root
  let count = 0
  const tagRe =
    /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>|<\?[^>]*>|<\/?([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g
  let last = 0
  let m: RegExpExecArray | null
  const text = (s: string): void => {
    if (s) current.children.push(decode(s))
  }
  while ((m = tagRe.exec(html))) {
    text(html.slice(last, m.index))
    last = tagRe.lastIndex
    const name = m[1]?.toLowerCase()
    if (!name) continue
    const closing = m[0][1] === '/'
    if (closing) {
      // Close the nearest open element of this name, if any (a stray end tag is ignored).
      for (let node: HtmlElement | null = current; node && node !== root; node = node.parent) {
        if (node.tag === name) {
          current = node.parent ?? root
          break
        }
      }
      continue
    }
    for (const closes of AUTO_CLOSE[name] ? [AUTO_CLOSE[name]] : []) {
      for (let node: HtmlElement | null = current; node && node !== root; node = node.parent) {
        if (closes.includes(node.tag)) {
          current = node.parent ?? root
          break
        }
        if (['ul', 'ol', 'table', 'div', 'section', 'article'].includes(node.tag)) break
      }
    }
    if (count >= maxNodes) continue
    count++
    const element: HtmlElement = {
      tag: name,
      attrs: parseAttrs(m[2] ?? ''),
      children: [],
      parent: current
    }
    current.children.push(element)
    if (RAW.has(name)) {
      // Raw content up to the closing tag is skipped (kept only for JSON-LD scripts).
      const end = html.toLowerCase().indexOf(`</${name}`, last)
      const raw = html.slice(last, end < 0 ? html.length : end)
      if (name === 'script' && /ld\+json/i.test(element.attrs.type ?? ''))
        element.children.push(raw)
      last = end < 0 ? html.length : html.indexOf('>', end) + 1 || html.length
      tagRe.lastIndex = last
      continue
    }
    if (!VOID.has(name) && !m[0].endsWith('/>')) current = element
  }
  text(html.slice(last))
  return root
}

// Every element under node, in document order. Iterative: a badly nested page can be thousands
// of levels deep.
export function* walk(node: HtmlElement): Generator<HtmlElement> {
  const stack: HtmlNode[] = [...node.children].reverse()
  while (stack.length) {
    const child = stack.pop()!
    if (typeof child === 'string') continue
    yield child
    for (let i = child.children.length - 1; i >= 0; i--) stack.push(child.children[i])
  }
}

export const find = (root: HtmlElement, test: (e: HtmlElement) => boolean): HtmlElement[] => {
  const out: HtmlElement[] = []
  for (const e of walk(root)) if (test(e)) out.push(e)
  return out
}

// All the text inside an element, spaces collapsed.
export function textOf(node: HtmlNode, depth = 0): string {
  if (typeof node === 'string') return node
  if (RAW.has(node.tag) || depth > 200) return ''
  return node.children
    .map((child) => textOf(child, depth + 1))
    .join(node.tag === 'br' ? '\n' : '')
    .replace(/\s+/g, ' ')
}
