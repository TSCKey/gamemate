# Search benchmark

Measures how well GameMate's search finds the right sources for a question, and what it costs.
It runs offline: every page comes from the saved fixtures here, served by a stand-in for the web
(`tests/helpers/fakeWeb.ts`) that answers like the MediaWiki API, Steam and RSS feeds, Mojang's
patch-note JSON and the patch-note pages GameMate reads.

```powershell
npm run bench:search
```

Results go to `out/search-bench/` (not committed): `summary-*.md` (the table), `results-*.json`
(every question, per variant, with breakdowns by language and game, and the failure lists) and,
for variant C, `model-*.json` (memory and timings of the model).

## Variants

- **A**: GameMate's search as the app runs it: `ask()` in `src/main/ai/assistant.ts` up to its
  first call to the AI, whose input is read to see what search found. Before the integration
  commit this was the old search (its numbers are in `docs/search-pipeline.md`); since then it is
  the rules-first pipeline end to end, so A and B should give the same results.
- **B**: the rules-first pipeline (`src/main/search`).
- **C**: B, plus a small model asked only when the rules are unsure (`model.ts`, `needsModel`).
  Needs `BENCH_MODEL` (a GGUF file) and GameMate's engine (llama-server).

```powershell
$env:BENCH_VARIANTS = 'B,C'; $env:BENCH_MODEL = 'C:\models\Qwen3.5-0.8B-Q4_K_M.gguf'; npm run bench:search
```

## Settings (environment variables)

| Variable                                                           | Default          | What it does                                                        |
| ------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------------- |
| `BENCH_VARIANTS`                                                   | `A,B`            | Which variants to run                                               |
| `BENCH_QUESTIONS`                                                  | `questions.json` | `questions-holdout.json` runs the second set                        |
| `BENCH_LATENCY_MS`                                                 | `0`              | Waited before every answer, like a round trip to the site           |
| `BENCH_HOST_GAP_MS`                                                | `0`              | The fetcher's gap between requests to one site (GameMate uses 1000) |
| `BENCH_ONLY`                                                       |                  | Comma-separated question ids                                        |
| `BENCH_MODEL`, `BENCH_DEVICE`, `BENCH_ENGINE`, `BENCH_MODEL_LABEL` |                  | Variant C, see `model.ts`                                           |
| `BENCH_REFINE_MS`                                                  | `4000`           | How long C may wait for the model                                   |

## Questions

`questions.json` has 84 labeled questions (8 games, 8 languages), written before the rules;
`questions-holdout.json` has 36 more, written after the rules were tuned on the first set and run
once without changing them. Each question has:

- `current`: the game GameMate is helping with (a fixture game's `key`)
- `intent`: `patch_notes`, `latest_update`, `how_to`, `lore`, `build_meta` or `general`
- `game`: the game it is about
- `sources`: fixture page ids (`<game>:wiki:<title>` or `<game>:official:<post id>`); any one of
  them at the top counts. `[]` means nothing should be found (small talk, or a game without
  official sources).

To add a question, add an entry with a new `id`. Only reference pages that exist in the fixtures.

## Modpack questions

`packs.bench.test.ts` asks `questions-packs.json` (45 questions: 19 about FTB StoneBlock 4, 13 about
All the Mods 10, 13 about Prominence II) of the real packs, so it needs them installed with
CurseForge; a pack that isn't there is left out. It only reads them, and nothing goes online.

    npm run bench:search -- packs

A question counts when what GameMate gives the AI has the right thing (`title`) and, where set, the
fact asked for (`fact`); a made-up name (`none`) counts when nothing is given. `BENCH_PACKS_DIR` is
another Instances folder, `BENCH_CACHE` keeps the index between runs, `BENCH_LABEL` names the result
file.

## Fixtures

`fixtures/games/*.json`, one file per game. **All of them are synthetic**: written for this
benchmark in the formats of the real sites, not copied from them (`"origin": "synthetic"`). Real
pages would make a better test, but game sites' texts are copyrighted, so saved copies of them
must stay out of the repository; a file with `"origin": "captured"` is for such copies kept
locally.

Each file has:

- `saved`: the player's GameMate id for the game (`null` for a game only named in questions)
- `wiki`: the MediaWiki site and its pages (`title`, `redirects`, `text` as lines, with
  `== Section ==` headings), or `null`
- `feeds`: the official sources, in the formats `src/main/games/officialSources.ts` reads:
  `steam` (by app id), `rss`, `minecraft-java`, `listing` (a page of links to articles) and
  `entries` (one page of many posts)

To add a game, add a file. Its feed addresses must be the ones in `officialSources.ts`, since the
benchmark reads them through GameMate's own registry and readers.

## Caveats

- The same person wrote the rules and both question sets. The held-out set is the fairer number.
- The stand-in wiki search finds pages that contain every word of the query, as MediaWiki's
  does; real wiki search is fuzzier, and real pages are longer and messier.
- Latency without `BENCH_LATENCY_MS` is only GameMate's own work; with it, a fixed delay per
  request stands in for the network.
