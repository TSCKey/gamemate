# Search pipeline

How GameMate finds what to read for a question (patch notes, updates, how-tos, lore, builds and
the meta), how well it does, and what it costs. The answer itself is written afterwards by the
player's chosen AI, local or cloud; that part is not covered here.

## Before: how a question became search results

1. The game: `gameContext()` (`src/main/games/current.ts`) took the current game, or another of the
   player's games when the question wrote its exact name. Games named any other way ("cs2", "val",
   "فالورانت", "valorent") were missed. Separately, `officialGameNamed()` matched the names in the
   official-sources registry, also exactly.
2. The kind of question: `detectIntent()` ran a list of regular expressions and the first match
   won, with no confidence.
3. Before asking the AI, at the same time (`assistant.ts`):
   - the wiki: `prefetchWiki()` guessed page titles from the question's English words (Latin
     letters only) and checked them in one request;
   - the official posts: `readOfficial()`, through the polite fetcher;
   - Google, through Gemini, only with the player's key.
4. `rankPassages()` scored the passages by hand-tuned rules (official, recent, patch notes, and how
   many of the question's words a passage mentions), `selectPassages()` kept at most four within
   4,500 characters, and `briefing()` gave them to the AI quoted as untrusted text.

No model was used before the answer. For questions in other languages, the answering model was the
query rewriter: the prompt told it to call `wiki_lookup` with an English topic, which costs one more
round of the model.

## Now: rules first (`src/main/search`)

| Step             | Module                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kind of question | `intent.ts`                      | Weighted words and phrases in all eight languages; each kind's score is 1 − ∏(1 − weight), and the confidence is the best score minus 0.6 × the second. Below 0.4 the question goes the default way ("general": wiki and official posts alike).                                                                                                                                                                                   |
| Game             | `games.ts`                       | The current game by default. A game the question names wins: its name, short forms ("cs2", "ow2", "bg3"), names in Arabic and Hindi script, short forms that are also words only next to a game word ("val patch notes", "in lol"), and typos in names of five letters or more ("valorent").                                                                                                                                      |
| Search words     | `query.ts`, `glossary.ts`        | Strips question words, the kind of question and the game's name; keeps "Last Judge" but drops "latest" in "latest patch"; turns common game words of the other seven languages into English ("Diamanten", "الألماس", "हीरे" → "diamond", "Mondherren" → "moon lord", "olho de cthulhu" → "Eye of Cthulhu"); finds versions ("1.4.5") and questions about test versions. Gives wiki titles to try and one to three search queries. |
| Sources          | `route.ts`                       | Patch notes, updates and the meta: official posts first (6 s), wiki second (2.5 s). How-tos, lore and the rest: wiki first (4 s), official posts (2.5 s) only when they are about the topic. Both are read at the same time.                                                                                                                                                                                                      |
| Wiki pages       | `findPages()` in `wiki.ts`       | All likely titles in one request (following redirects, also to a section), else the wiki's own search for the topic; at most two pages read.                                                                                                                                                                                                                                                                                      |
| Ranking          | `rank.ts`                        | BM25 over the pages found for the question, plus: official posts and recent dates for what is current, the wiki for how things work, a title that names the topic, the version asked about, a trusted site, test versions ranked down unless asked for. Duplicates dropped: the same page, the same patch from the studio and Steam, the same title on the same day, or nearly the same text.                                     |
| Caching          | `boundedCache.ts`, `pipeline.ts` | Results for 5 minutes for news and patch notes, 30 minutes otherwise; at most 40 results and 400,000 characters. Each entry can now have its own lifetime and a cache can be bounded by size; the fetcher's page store (8 million characters) and the saved official pages (3 million) now are.                                                                                                                                   |
| Offline, stop    | `pipeline.ts`                    | No source reachable and nothing saved: "offline", not an error. Sources answered but nothing fits: "nothing found". The player's stop ends the search at once; a source that runs out of time is left out. Saved official pages are now also used when robots.txt can't be read either (offline after a restart).                                                                                                                 |

Page text is still cleaned and quoted as untrusted data (`untrusted.ts`): nothing read from a page
can act as an instruction to any model.

## Measuring it (`scripts/search-bench`)

See the [benchmark's README](../scripts/search-bench/README.md). In short: 84 labeled questions
plus 36 held out, 8 games, 8 languages, served offline from synthetic fixtures in the real sites'
formats, through GameMate's own wiki and official readers.

## Results (2026-11-28, owner's laptop: RTX 4050 Laptop 6 GB, Windows 11)

Variants: **A** GameMate's search before this work (main at 9a2b5b1), **B** rules first, **C** B
plus a small model asked only when the rules are unsure (a weak kind of question, or topic words
they couldn't put into English), for the kind of question and the topic's English name.

**Route** counts the kind of question as right when it sends the question to the right sources
(about what's current, or not). **Top-1/top-3**: a page that belongs at the top is first / among the
first three passages given to the AI. **Nothing found** is for small talk and a game without
official sources, where giving nothing is right.

### Main set (84 questions)

The rules were written after the questions, so B's numbers here are optimistic.

| Variant         | Intent  | Route    | Game     | Top-1   | Top-3   | Nothing found | Model calls |
| --------------- | ------- | -------- | -------- | ------- | ------- | ------------- | ----------- |
| A               | 77%     | 94%      | 88%      | 63%     | 74%     | 6/6           | –           |
| B, first run    | 95%     | 99%      | 100%     | 91%     | 97%     | 5/6           | –           |
| **B**           | **96%** | **100%** | **100%** | **95%** | **99%** | **6/6**       | –           |
| C, Qwen3.5 0.8B | 95%     | 99%      | 100%     | 94%     | 97%     | 6/6           | 14          |
| C, Qwen3.5 2B   | 95%     | 99%      | 100%     | 96%     | 100%    | 6/6           | 14          |

Between the first run and B, four general rules changed after reading the misses: builds and the
meta weigh wiki and official pages evenly; recent patch notes with a version beat posts about an
update to come; for patch and news questions a wiki page needs a title about the topic; and German
and English "which … are the strongest/best" became a meta phrase. A bug also surfaced: cues that
skip words used `\S`, which folding turned into `\s`.

### Held-out set (36 questions, written after tuning, run once)

| Variant         | Intent  | Route   | Game     | Top-1   | Top-3   | Nothing found | Model calls |
| --------------- | ------- | ------- | -------- | ------- | ------- | ------------- | ----------- |
| A               | 67%     | 86%     | 97%      | 59%     | 68%     | 2/2           | –           |
| **B**           | **86%** | **92%** | **100%** | **91%** | **94%** | **2/2**       | –           |
| C, Qwen3.5 0.8B | 92%     | 97%     | 100%     | 85%     | 91%     | 2/2           | 14          |
| C, Qwen3.5 2B   | 89%     | 94%     | 100%     | 88%     | 94%     | 2/2           | 14          |

### By language (top-3, main set / held-out)

|     | en          | de          | ar        | fr, es, pt, it, hi |
| --- | ----------- | ----------- | --------- | ------------------ |
| A   | 89% / 86%   | 58% / 75%   | 45% / 0%  | 50% / 25%          |
| B   | 100% / 100% | 100% / 100% | 91% / 50% | 100% / 100%        |

### Time and requests

Cold caches; without network delay this is only GameMate's own work.

| Variant                                                   | Median                  | p95                   | Requests (median) |
| --------------------------------------------------------- | ----------------------- | --------------------- | ----------------- |
| A, no delay                                               | 2 ms                    | 5 ms                  | 5                 |
| B, no delay                                               | 2 ms                    | 5 ms                  | 6                 |
| A, 150 ms per request + the fetcher's 1 s gap per site    | 1.23 s                  | 4.1 s                 | 5                 |
| B, same                                                   | 1.23 s                  | 4.1 s                 | 5                 |
| C, extra per model call (0.8B / 2B, on the graphics card) | 1.1–1.2 s / 0.34–0.41 s | 1.7–3.4 s / 0.6–0.7 s | –                 |

With a network, the time is the official sites: requests to one site are spaced a second apart,
and a site with a listing and two articles takes about 3 s. B is no slower than A.

### Memory

- **A and B:** no model. The pipeline's own memory is a few MB. Everything it keeps is bounded:
  results 40 entries and 400,000 characters, the fetcher's pages 200 and 8 million characters,
  saved official pages 120 and 3 million characters, wiki pages 60 and lookups 100.
- **C:** a llama-server of its own, text only, 2,048 tokens of context, on the graphics card.
  Memory is Task Manager's private working set (and working set):

  | Model               | File     | Load      | Unload | Load again | After loading     | After 14 calls            |
  | ------------------- | -------- | --------- | ------ | ---------- | ----------------- | ------------------------- |
  | Qwen3.5 0.8B Q4_K_M | 533 MB   | 1.7–1.8 s | 0.15 s | 1.6 s      | 175 MB (745 MB)   | 360–540 MB (945–1,130 MB) |
  | Qwen3.5 2B Q4_K_M   | 1,281 MB | 2.2–3.3 s | 0.2 s  | 2.2 s      | 185 MB (1,500 MB) | 300 MB (1,620 MB)         |

  Graphics memory couldn't be read per process (nvidia-smi gives no per-process figures with this
  driver); the 2026-11-19 measurements put these models, text only, at about 0.7 GB and 1.4 GB.
  Why the 0.8B answered more slowly than the 2B on the same card wasn't investigated.

### Where it goes wrong

- **The model made things worse:** the 0.8B took "reinhardt" and "elytra repair" for patch-note
  questions (losing the right page) and moved "vandal or phantom" down; the 2B made up a topic for
  "كيف أصلح الإليترا؟" (repairing elytra) and put the Creeper page first.
- **The model made things better:** the 2B found Hornet for "من هي هورنت؟". That was the only one
  of 28 model calls that turned a miss into a hit.
- **Every variant failed:** Arabic transliterations of names, "قصة تريسر" (Tracer) and
  "كيف أهزم عين كثولو؟" (Eye of Cthulhu). No rule can map them, and the models mostly didn't either.
- **B's weak spots:** English questions that don't say what kind they are (held-out intent 78% in
  English, falling back to the general search, which still found the right page in most cases);
  names of a game's own things in other languages that aren't made of common words ("Letzter
  Richter" works because "letzter" and "Richter" are in the word list; a name like "Hornisse" for
  Hornet wouldn't); and words like "add" or "anything" counting as topic words.

### Live check

The real wikis and official sites, GameMate's answer path (`ask()` in the main process) with the
built-in engine and Qwen3.5 2B, in an isolated profile; 12 questions, 2026-11-28:

- **Wiki pages, first:** Diamond for "how do i find diamonds" and "Wo finde ich Diamanten?", Nether
  Portal for "كيف اصنع بوابة النذر؟", Moon Lord, Last Judge.
- **Official posts:** Minecraft 26.3 (the release, above the newer pre-releases) for the latest
  update, VALORANT Patch Notes 13.10, Overwatch's newest patch notes for "was widowmaker
  nerfed", CS2's Steam posts while Minecraft was the current game.
- **Nothing found, as it should be:** "fortnite patch notes" (with "no official source for
  Fortnite") and "thanks!".
- **Fixed after the live check:** for "Welche Waffen sind gerade in Apex am stärksten?" the meta
  search also gave posts unrelated to weapons (an anti-cheat report). Meta questions that name
  something now keep only official posts about it, as how-to questions do. The benchmark numbers
  didn't change.
- Search took 0.6–1 s, and up to 3.3 s for a cold VALORANT site (a listing and two articles,
  spaced a second apart). Whole answers took 3–14 s.
- **Not search:** the 2B's Arabic answer about the portal was poor ("بوابة النهر", river portal),
  although it was given the right page.

## Decision

**Ship B, the rules alone.** It finds a right page in the top three for 99% of the main set and
94% of the held-out set (A: 74% and 68%), for every language, at no extra time, requests or
memory. It is integrated into `assistant.ts`: the up-front search before every answer, plus game
mentions in `current.ts`.

**No model for search.** A separate small model (0.8B) is worse than the rules on both sets and
would add a download, about 1.7 s to load and 0.2–0.5 GB of memory (plus graphics memory) while
loaded. Using the main model when it is already loaded (2B) costs no extra memory and about
0.4 s on the questions the rules are unsure about, but it gained one question and lost one.
That is not worth the time or the risk of a made-up topic.

The `refine` hook in `search/pipeline.ts` stays (tested, unused): a model gets its turn only if it
measurably beats the rules in this benchmark. Reasonable conditions for that: it is already loaded
for the answer, it fixes transliterated names without inventing topics, and it is asked only for
questions with words the rules couldn't put into English. A table of the names players write in
Arabic script for each game's bosses and characters would also be a rules-only way to close that
gap.

Nothing new is sent online: as before, only the topic (now in English where GameMate knows the
words) and likely page titles go to the game's wiki, and only the page address to official sites.
For a game the player doesn't have, only its official posts are read up front; its wiki is left
to the AI's `game_wiki` tool, as before. The Privacy Policy therefore needs no change, and there
are no new settings or texts to translate.

## Modpacks: what the pack itself defines (2026-12-12)

The mod index (`src/main/games/mods`) read only the mods' jars, recipe scripts and datapack recipes.
It now also reads what the pack adds (`packContent.ts`): FTB Quests (SNBT and JSON5, texts in the
quest, in `lang/` or as `{key}`), `kubejs/assets` and other resource folders, KubeJS display names
(as text), datapack definitions with a title (StoneBlock 4's Echoes), and names in configs (never
the values). Each entry keeps its kind and source file; the pack's name and version are kept once.
Only the part whose files changed is read again, and the jars aren't touched.

Order for a question in a pack: the pack's index, the mod's wiki (skipped when the pack's own quests
say how and no recipe does) or its Modrinth page, then the web with the pack's name in the query.
`search/fuzzy.ts` holds the matching rules: typos by word length (under 4 letters none, 4-7 one,
8-11 two, 12 and up three), filler words ignored, any word order, exact names first.
`ai/honest.ts` writes "couldn't find it" when every source is empty, without asking the AI, and
catches replies that claim something doesn't exist.

`scripts/search-bench/packs.bench.test.ts`, 45 questions on the installed packs:

|                                     | Before | After |
| ----------------------------------- | ------ | ----- |
| Right thing given to the AI         | 9/45   | 45/45 |
| StoneBlock 4                        | 1/19   | 19/19 |
| All the Mods 10                     | 3/13   | 13/13 |
| Prominence II                       | 5/13   | 13/13 |
| With typos                          | 5/15   | 15/15 |
| Made-up names answered with nothing | 0/3    | 3/3   |

The rules were tuned on these questions. For two of them, whose names only appear as a quest's task,
the expected quest was corrected during the work; "before" couldn't find either. A fairer check:
120 random quest names from four other packs (All the Mods 11, Craft to Exile 2, Architect's Exodus,
Roguelike Adventures and Dungeons 2) were found 113 times as written and 109 times with one wrong
letter.

StoneBlock 4 (437 mods) on the owner's laptop: 8 s for the first build, 1 s when nothing changed,
30 MB on disk, of which 0.9 MB is the pack's own content; about 2 MB more memory than before while
a question uses it, and none when idle.

Not read: quest books other than FTB Quests (Better Questing, Heracles, Vault Hunters' own), and
resource packs the player added.

## Extending it

- **A question to the test set:** an entry in `scripts/search-bench/questions.json` with the
  pages that belong at the top. Run `npm run bench:search`.
- **A game:** a fixture file in `scripts/search-bench/fixtures/games/` (wiki pages and official
  feeds). If it has official sources, they go in `src/main/games/officialSources.ts`; other names
  players use for it go in `BUILT_IN` in `src/main/search/games.ts`.
- **A word in another language:** an entry in `src/main/search/glossary.ts`.
- **A phrase for a kind of question:** a cue in `src/main/search/intent.ts`, with a test in
  `tests/search-intent.test.ts`. Write cues in lower case without `\S`, `\W` or `\D` (cues are
  folded, which would change them).
