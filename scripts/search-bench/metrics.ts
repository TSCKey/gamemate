// Scores one search variant against the labeled questions (questions.json): kind of question,
// game, whether a page that belongs at the top is first (top-1) or among the first three (top-3),
// time and requests. Pure functions, so the numbers can be checked.

export interface Question {
  id: string
  lang: string
  current: string
  question: string
  intent: string
  game: string
  sources: string[]
}

export interface Observed {
  id: string
  // The kind of question search used (after any fallback to 'general').
  intent: string
  // Corpus key of the game it searched for.
  game: string | null
  // Fixture ids of the passages it would give the AI, best first.
  results: string[]
  ms: number
  requests: number
  status?: string
  modelCalls?: number
  modelMs?: number
}

export interface Scored extends Observed {
  lang: string
  expectedIntent: string
  expectedGame: string
  intentOk: boolean
  // The kind of question is right where it matters for the sources: about what's current, or not.
  routeOk: boolean
  gameOk: boolean
  // null for questions where nothing should be found.
  top1: boolean | null
  top3: boolean | null
  // Questions where nothing should be found: nothing was given.
  abstained: boolean | null
}

const TIMELY = new Set(['patch_notes', 'latest_update', 'build_meta'])

export function score(question: Question, observed: Observed): Scored {
  const want = new Set(question.sources)
  const empty = question.sources.length === 0
  return {
    ...observed,
    lang: question.lang,
    expectedIntent: question.intent,
    expectedGame: question.game,
    intentOk: observed.intent === question.intent,
    routeOk: TIMELY.has(observed.intent) === TIMELY.has(question.intent),
    gameOk: observed.game === question.game,
    top1: empty ? null : want.has(observed.results[0] ?? ''),
    top3: empty ? null : observed.results.slice(0, 3).some((r) => want.has(r)),
    abstained: empty ? observed.results.length === 0 : null
  }
}

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index]
}

export interface Summary {
  questions: number
  intent: number
  route: number
  game: number
  top1: number
  top3: number
  // Of the questions where nothing should be found.
  abstain: number
  abstainOf: number
  msMedian: number
  msP95: number
  requestsMedian: number
  modelCalls: number
}

const share = (items: (boolean | null)[]): number => {
  const counted = items.filter((x): x is boolean => x !== null)
  return counted.length ? counted.filter(Boolean).length / counted.length : 0
}

export function summarize(scored: Scored[]): Summary {
  const empties = scored.filter((s) => s.abstained !== null)
  return {
    questions: scored.length,
    intent: share(scored.map((s) => s.intentOk)),
    route: share(scored.map((s) => s.routeOk)),
    game: share(scored.map((s) => s.gameOk)),
    top1: share(scored.map((s) => s.top1)),
    top3: share(scored.map((s) => s.top3)),
    abstain: share(empties.map((s) => s.abstained)),
    abstainOf: empties.length,
    msMedian: percentile(
      scored.map((s) => s.ms),
      50
    ),
    msP95: percentile(
      scored.map((s) => s.ms),
      95
    ),
    requestsMedian: percentile(
      scored.map((s) => s.requests),
      50
    ),
    modelCalls: scored.reduce((sum, s) => sum + (s.modelCalls ?? 0), 0)
  }
}

const pct = (x: number): string => `${Math.round(x * 100)}%`

export function table(summaries: Record<string, Summary>): string {
  const rows = Object.entries(summaries).map(
    ([name, s]) =>
      `| ${name} | ${pct(s.intent)} | ${pct(s.route)} | ${pct(s.game)} | ${pct(s.top1)} | ${pct(s.top3)} | ${Math.round(s.abstain * s.abstainOf)}/${s.abstainOf} | ${s.msMedian.toFixed(0)} | ${s.msP95.toFixed(0)} | ${s.requestsMedian} | ${s.modelCalls} |`
  )
  return [
    '| Variant | Intent | Route | Game | Top-1 | Top-3 | Nothing found when right | Median ms | p95 ms | Requests (median) | Model calls |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows
  ].join('\n')
}

// Accuracy by one field (language or game), for where a variant does poorly.
export function breakdown(
  scored: Scored[],
  by: (s: Scored) => string
): Record<string, { n: number; top3: number; intent: number; game: number }> {
  const groups = new Map<string, Scored[]>()
  for (const s of scored) groups.set(by(s), [...(groups.get(by(s)) ?? []), s])
  return Object.fromEntries(
    [...groups].map(([key, items]) => [
      key,
      {
        n: items.length,
        top3: share(items.map((s) => s.top3)),
        intent: share(items.map((s) => s.intentOk)),
        game: share(items.map((s) => s.gameOk))
      }
    ])
  )
}

// Where a variant did worse than the rules alone (lost a top-3 hit, or the game or intent), and
// the questions no variant got.
export function failureModes(
  runs: Record<string, Scored[]>,
  reference = 'B'
): { worse: { variant: string; id: string; what: string }[]; allFailed: string[] } {
  const base = new Map((runs[reference] ?? []).map((s) => [s.id, s]))
  const worse: { variant: string; id: string; what: string }[] = []
  for (const [variant, scored] of Object.entries(runs)) {
    if (variant === reference) continue
    for (const s of scored) {
      const b = base.get(s.id)
      if (!b) continue
      const lost = [
        b.top3 && !s.top3 ? 'top-3' : '',
        b.top1 && !s.top1 ? 'top-1' : '',
        b.gameOk && !s.gameOk ? 'game' : '',
        b.intentOk && !s.intentOk ? 'intent' : '',
        b.abstained && s.abstained === false ? 'found something for small talk' : ''
      ].filter(Boolean)
      if (lost.length) worse.push({ variant, id: s.id, what: lost.join(', ') })
    }
  }
  const ids = new Set(Object.values(runs).flatMap((r) => r.map((s) => s.id)))
  const allFailed = [...ids].filter((id) =>
    Object.values(runs).every((r) => {
      const s = r.find((x) => x.id === id)
      return s && (s.top3 === false || s.abstained === false)
    })
  )
  return { worse, allFailed }
}
