// Reads SNBT, the text form of Minecraft's data that FTB Quests saves its quests in: like JSON,
// with bare keys, entries separated by line breaks or commas, and numbers with a letter for their
// type (0.5d). Only ever read as text; nothing in it is run.

const MAX_DEPTH = 60

export function parseSnbt(text: string): unknown {
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0
  const fail = (what: string): never => {
    throw new Error(`SNBT: ${what} at ${at}`)
  }
  // White space, commas between entries, and comments (# or //, which some packs leave in).
  const skip = (): void => {
    while (at < text.length) {
      const c = text[at]
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === ',' || c === ';') at++
      else if (c === '#' || (c === '/' && text[at + 1] === '/')) {
        const end = text.indexOf('\n', at)
        at = end < 0 ? text.length : end + 1
      } else break
    }
  }
  const quoted = (): string => {
    const quote = text[at++]
    let out = ''
    while (at < text.length) {
      const c = text[at++]
      if (c === quote) return out
      if (c !== '\\') {
        out += c
        continue
      }
      const next = text[at++]
      if (next === 'n') out += '\n'
      else if (next === 't') out += '\t'
      else if (next === 'r') continue
      else if (next === 'u') {
        const code = Number.parseInt(text.slice(at, at + 4), 16)
        if (Number.isNaN(code)) return fail('bad character code')
        out += String.fromCharCode(code)
        at += 4
      } else out += next ?? ''
    }
    return fail('text without an end')
  }
  const bare = (pattern: RegExp): string => {
    const start = at
    while (at < text.length && pattern.test(text[at])) at++
    if (start === at) return fail('unexpected character')
    return text.slice(start, at)
  }
  const value = (depth: number): unknown => {
    if (depth > MAX_DEPTH) return fail('too deep')
    skip()
    const c = text[at]
    if (c === '{') {
      at++
      // No prototype, so a key like "__proto__" is only a key.
      const out = Object.create(null) as Record<string, unknown>
      for (;;) {
        skip()
        if (at >= text.length) return fail('group without an end')
        if (text[at] === '}') {
          at++
          return out
        }
        const key = text[at] === '"' || text[at] === "'" ? quoted() : bare(/[^\s:{}[\],"']/)
        skip()
        if (text[at] !== ':') return fail('missing ":"')
        at++
        out[key] = value(depth + 1)
      }
    }
    if (c === '[') {
      at++
      // Number lists say their type first: [I; 1, 2].
      if (/^[BIL];/.test(text.slice(at, at + 2))) at += 2
      const out: unknown[] = []
      for (;;) {
        skip()
        if (at >= text.length) return fail('list without an end')
        if (text[at] === ']') {
          at++
          return out
        }
        out.push(value(depth + 1))
      }
    }
    if (c === '"' || c === "'") return quoted()
    const word = bare(/[^\s,;{}[\]"']/)
    if (word === 'true') return true
    if (word === 'false') return false
    const number = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[bslfd]?$/i.exec(word)
    return number ? Number(number[1]) : word
  }
  return value(0)
}
