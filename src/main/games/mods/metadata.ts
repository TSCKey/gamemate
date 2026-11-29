// A mod's name, version, description and links from its jar: fabric.mod.json, quilt.mod.json,
// or Forge's and NeoForge's mods.toml. Mods write these by hand, so every field is optional and
// odd files are read as far as they go.
import type { ModLinks, ModMeta } from './types'

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const url = (value: unknown): string | undefined => {
  const text = str(value)
  return /^https?:\/\/\S+$/i.test(text) ? text : undefined
}

function links(contact: Record<string, unknown> | undefined): ModLinks {
  if (!contact) return {}
  const out: ModLinks = {}
  const homepage = url(contact.homepage) ?? url(contact.website)
  const wiki = url(contact.wiki) ?? url(contact.docs) ?? url(contact.documentation)
  const source = url(contact.sources) ?? url(contact.source)
  const issues = url(contact.issues)
  if (homepage) out.homepage = homepage
  if (wiki) out.wiki = wiki
  if (source) out.source = source
  if (issues) out.issues = issues
  return out
}

// JSON as mods write it: sometimes with a byte-order mark, comments or raw line breaks inside
// strings, which JSON.parse refuses.
export function lenientJson(text: string): unknown {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  try {
    return JSON.parse(clean)
  } catch {
    return JSON.parse(relaxed(clean))
  }
}

// The text with comments outside strings removed, line breaks inside strings escaped, and
// trailing commas dropped.
function relaxed(text: string): string {
  let out = ''
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (c === '\\') {
        out += c + (text[i + 1] ?? '')
        i++
      } else if (c === '"') {
        inString = false
        out += c
      } else if (c === '\n') {
        out += '\\n'
      } else if (c !== '\r') {
        out += c
      }
    } else if (c === '"') {
      inString = true
      out += c
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++
      out += '\n'
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      i = end < 0 ? text.length : end + 1
    } else {
      out += c
    }
  }
  return out.replace(/,(\s*[}\]])/g, '$1')
}

export function fabricMeta(text: string): ModMeta[] {
  const json = lenientJson(text) as Record<string, unknown>
  const id = str(json.id)
  if (!id) return []
  return [
    {
      id,
      name: str(json.name) || id,
      version: str(json.version),
      description: str(json.description).slice(0, 600),
      links: links(json.contact as Record<string, unknown> | undefined),
      loader: 'fabric'
    }
  ]
}

export function quiltMeta(text: string): ModMeta[] {
  const json = lenientJson(text) as { quilt_loader?: Record<string, unknown> }
  const loader = json.quilt_loader
  const id = str(loader?.id)
  if (!loader || !id) return []
  const metadata = (loader.metadata ?? {}) as Record<string, unknown>
  return [
    {
      id,
      name: str(metadata.name) || id,
      version: str(loader.version),
      description: str(metadata.description).slice(0, 600),
      links: links(metadata.contact as Record<string, unknown> | undefined),
      loader: 'quilt'
    }
  ]
}

// The parts of TOML that mods.toml uses: tables, arrays of tables, and key = "string",
// '''multi-line''' or number values. Everything else is skipped.
export function readToml(text: string): {
  top: Record<string, string>
  tables: { name: string; values: Record<string, string> }[]
} {
  const top: Record<string, string> = {}
  const tables: { name: string; values: Record<string, string> }[] = []
  let current = top
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line || line.startsWith('#')) continue
    const table = /^\[\[?\s*([^\]]+?)\s*\]\]?/.exec(line)
    if (table) {
      const values: Record<string, string> = {}
      tables.push({ name: table[1], values })
      current = values
      continue
    }
    const pair = /^([A-Za-z0-9_.-]+)\s*=\s*(.*)$/.exec(line)
    if (!pair) continue
    const [, key, rest] = pair
    let value: string
    const triple = /^('''|""")/.exec(rest)
    if (triple) {
      const quote = triple[1]
      let body = rest.slice(3)
      while (!body.includes(quote) && i + 1 < lines.length) body += `\n${lines[++i]}`
      value = body.slice(0, body.indexOf(quote) >= 0 ? body.indexOf(quote) : undefined)
    } else if (rest.startsWith('"')) {
      const match = /^"((?:[^"\\]|\\.)*)"/.exec(rest)
      value = match ? match[1].replace(/\\n/g, '\n').replace(/\\(["\\])/g, '$1') : ''
    } else if (rest.startsWith("'")) {
      value = /^'([^']*)'/.exec(rest)?.[1] ?? ''
    } else {
      value = rest.replace(/\s+#.*$/, '').trim()
    }
    current[key] = value.trim()
  }
  return { top, tables }
}

// Forge and NeoForge. "${file.jarVersion}" is filled from the jar's manifest.
export function tomlMeta(text: string, loader: 'forge' | 'neoforge', jarVersion = ''): ModMeta[] {
  const { top, tables } = readToml(text)
  return tables
    .filter((t) => t.name === 'mods' && t.values.modId)
    .map((t) => {
      const v = t.values
      const version = /\$\{/.test(v.version ?? '') ? jarVersion : (v.version ?? '')
      const meta: ModLinks = {}
      const homepage = url(v.displayURL)
      const issues = url(v.issueTrackerURL) ?? url(top.issueTrackerURL)
      if (homepage) meta.homepage = homepage
      if (issues) meta.issues = issues
      return {
        id: v.modId,
        name: v.displayName || v.modId,
        version,
        description: (v.description ?? '').slice(0, 600),
        links: meta,
        loader
      }
    })
}

// "Implementation-Version: 1.227.0" from META-INF/MANIFEST.MF.
export function manifestVersion(text: string): string {
  return /^Implementation-Version:\s*(.+)$/m.exec(text)?.[1].trim() ?? ''
}
