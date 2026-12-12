// The modpack part of the search benchmark: questions about things the packs themselves define
// (quests, NPCs, pack-only items and mechanics), typos included, answered from real installs of
// three CurseForge packs. Reads the packs only; a pack that isn't installed is left out. No
// network.
//
//   npm run bench:search -- packs            (BENCH_PACKS_DIR=<Instances folder> to look elsewhere)
//
// A question is a hit when what GameMate gives the AI first (the findings it would choose) is the
// right thing and holds the fact asked for. For made-up names, finding nothing is the hit.
// Results go to out/search-bench/packs-<label>.json (BENCH_LABEL, "run" by default).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { homedir, tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { buildPackIndex, cacheSize, loadJarIndex } from '../../src/main/games/mods/packIndex'
import * as modSearch from '../../src/main/games/mods/modSearch'
import { FindingWriter } from '../../src/main/games/mods/modAnswer'

interface PackQuestion {
  pack: string
  q: string
  title?: string
  fact?: string
  none?: boolean
  tags: string[]
}

const set = JSON.parse(readFileSync(join(__dirname, 'questions-packs.json'), 'utf8')) as {
  packs: Record<string, string>
  questions: PackQuestion[]
}
const root = process.env.BENCH_PACKS_DIR ?? join(homedir(), 'curseforge', 'minecraft', 'Instances')
// BENCH_CACHE keeps the index between runs (the first run then reads every jar once).
const cacheDir = process.env.BENCH_CACHE ?? mkdtempSync(join(tmpdir(), 'gamemate-pack-bench-'))
const label = process.env.BENCH_LABEL ?? 'run'

// What GameMate gave the AI before the pack content index: the best hit, and a second one when
// nearly as good and of another kind, when at least half the question's words matched.
function chooseBefore(hits: modSearch.ModHit[]): modSearch.ModHit[] {
  const chosen = hits.slice(0, 1)
  const second = hits[1]
  if (second && second.score > hits[0].score * 0.8 && second.doc.kind !== hits[0].doc.kind)
    chosen.push(second)
  return chosen.filter((h) => h.coverage >= 0.5)
}

describe('modpack questions', () => {
  it('are answered from the pack’s own files', async () => {
    const rows: Record<string, unknown>[] = []
    const builds: Record<string, unknown>[] = []
    for (const [id, folder] of Object.entries(set.packs)) {
      const instance = join(root, folder)
      if (!existsSync(join(instance, 'mods'))) {
        console.log(`Not installed, left out: ${folder}`)
        continue
      }
      const summary = await buildPackIndex({ instance, cacheDir, language: 'en_us' })
      const started = performance.now()
      const search = new modSearch.PackSearch(summary)
      const loadMs = Math.round(performance.now() - started)
      const writer = new FindingWriter(summary, search, {
        jar: (i) => loadJarIndex(cacheDir, summary.jars[i].cache)
      })
      const content = (summary as { content?: { entries: unknown[] } }).content
      builds.push({
        pack: folder,
        mods: summary.mods.length,
        buildMs: summary.buildMs,
        searchLoadMs: loadMs,
        docs: search.docs.length,
        summaryBytes: JSON.stringify(summary).length,
        contentEntries: content?.entries.length ?? 0,
        contentBytes: content ? JSON.stringify(content).length : 0
      })
      for (const question of set.questions.filter((x) => x.pack === id)) {
        const at = performance.now()
        const hits = search.search(question.q, 6)
        const ms = performance.now() - at
        const findings: { title: string; text: string }[] = []
        const chosen = search.find?.(question.q).chosen ?? chooseBefore(hits)
        for (const hit of chosen) findings.push(await writer.write(hit, () => null))
        const right = question.title ? new RegExp(question.title, 'i') : null
        const fact = question.fact ? new RegExp(question.fact, 'i') : null
        const hit = question.none
          ? findings.length === 0
          : findings.some((f) => right!.test(f.title) && (!fact || fact.test(f.text)))
        rows.push({
          pack: id,
          q: question.q,
          tags: question.tags,
          hit,
          top3: question.none ? hit : hits.slice(0, 3).some((h) => right!.test(h.doc.title)),
          given: findings.map((f) => f.title),
          ms: Math.round(ms)
        })
      }
    }
    const rate = (list: typeof rows, key: 'hit' | 'top3' = 'hit'): string =>
      `${list.filter((r) => r[key]).length}/${list.length}`
    const tags = [...new Set(rows.flatMap((r) => r.tags as string[]))]
    const result = {
      hit: rate(rows),
      top3: rate(rows, 'top3'),
      byPack: Object.fromEntries(
        Object.keys(set.packs).map((p) => [p, rate(rows.filter((r) => r.pack === p))])
      ),
      byTag: Object.fromEntries(
        tags.map((t) => [t, rate(rows.filter((r) => (r.tags as string[]).includes(t)))])
      ),
      builds,
      cache: await cacheSize(cacheDir),
      rows
    }
    const out = join(__dirname, '..', '..', 'out', 'search-bench')
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, `packs-${label}.json`), JSON.stringify(result, null, 2))
    const { rows: _rows, ...head } = result
    console.log(JSON.stringify(head, null, 2))
    for (const r of rows)
      console.log(
        `${r.hit ? 'ok  ' : 'MISS'} ${r.pack} | ${r.q} → ${JSON.stringify(r.given)} ${r.ms}ms`
      )
    expect(_rows.length).toBeGreaterThanOrEqual(0)
  })
})
