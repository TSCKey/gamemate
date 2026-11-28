# GameMate memory baseline

How much memory GameMate takes, measured the same way every time with
[`ram-scenario.mjs`](ram-scenario.mjs). Each later change adds a column (or a table) here,
measured with the same scenario.

## How it is measured

- **Build:** the production bundle (`npx electron-vite build`), run unpackaged from `out/` with
  its own `--user-data-dir`. Each run starts fresh from a seed profile: no chat or cache carries
  over, and no other GameMate is running.
- **Readings:** at each stage the script takes two readings.
  - **Windows:** the private working set of every process in GameMate's tree, llama-server
    included. This is the "Memory (private working set)" column in Task Manager's Details tab,
    read from the same performance counter.
  - **Electron's own view:** `app.getAppMetrics()` per process, `process.memoryUsage()` of the
    main process, every window with its page and whether it is visible, and what the main
    process has loaded. It comes from the developer memory log (`src/main/system/memoryLog.ts`),
    which runs only from source with `GAMEMATE_MEMLOG=1` and never in a release build.
- **Runs:** three of them; every number below is the median.
- **The scenario, in order:**
  1. Wait 30 s after start.
  2. Do each of these in turn:
     - a. Open all seven Settings tabs.
     - b. Ask three chat questions, all answered by the local model; the second needs the wiki.
     - c. Ask two spoken questions with the microphone. Nobody speaks; the room's sound is
       recorded and transcribed by Whisper all the same.
     - d. Have two answers read aloud by the natural voice.
     - e. Open the in-game window and a comment pop-up, then hide both.
     - f. Turn on the companion (commentary) with a game in front for 60 s.
     - g. Switch the language to German and back, in the General tab's picker.
  3. Hide everything and minimize the main window.
  4. Wait 30 s.
  5. Wait 5 more minutes.
- **Simulated game:** no game was launched. A plain 1280×720 window titled "GameMate perf fake
  game" stands in for Apex Legends, through the existing developer switch `GAMEMATE_GAME_WINDOW`
  with `GAMEMATE_GAME_ID=steam-1172470`. The companion reached "watching" in all three runs and
  ran Apex's kill-feed and HUD reading on that window. The window shows no game, so no events
  were found and the comment writer never started.
- **Cloud engine:** none was used. Gemini is turned off in the test profile, and no API key was
  entered.

To repeat it:

```powershell
npx.cmd electron-vite build
node docs/perf/ram-scenario.mjs --seed <seed profile> --work <scratch folder> --runs 3
```

## Baseline: 2026-11-28, main at 23f9b2d (GameMate 0.4.0)

PC: the owner's laptop (RTX 4050 Laptop 6 GB + AMD integrated graphics), Windows 11.

Settings, as in the owner's install:

- Built-in engine with Qwen3.5 2B, "save graphics memory" on (images are read on the
  integrated graphics, whose memory is system RAM).
- Voice input on, speech model "best" (Whisper small).
- Natural voice Kokoro.
- Companion off, except during step 2f.
- Comment writer (LFM2.5) downloaded.

### Private working set, MB (Task Manager's "Memory"), median of 3 runs

| Stage | Total MB | Main | Renderers | GPU | Utility | External (LLM etc.) |
|---|---|---|---|---|---|---|
| 1. Fresh idle (30 s) | **167** | 46 | 61 | 53 | 7 | 0 |
| 2a. After panels | 208 | 48 | 71 | 79 | 7 | 0 |
| 2b. After chat | 1,670 | 59 | 72 | 95 | 7 | 1,445 |
| 2c. After voice input | 2,340 | 50 | 773 | 62 | 14 | 1,445 |
| 2d. After voice output | 3,232 | 52 | 1,652 | 69 | 13 | 1,445 |
| 2e. After overlay/toast | 3,229 | 53 | 1,643 | 77 | 13 | 1,445 |
| 2f. After companion | 3,479 | 317 | 1,637 | 65 | 13 | 1,445 |
| 2g. After language switch | 3,467 | 270 | 1,633 | 98 | 13 | 1,445 |
| 4. Idle 30 s after use | **3,431** | 269 | 1,633 | 66 | 13 | 1,445 |
| 5. Idle +5 min | **182** | 51 | 72 | 49 | 10 | 0 |

Runs at stage 4: 3,469 / 3,431 / 3,373. Runs at stage 5: 162 / 214 / 182.

### Working set, MB (includes pages shared with other programs), median of 3 runs

| Stage | Total MB | Main | Renderers | GPU | Utility | External (LLM etc.) |
|---|---|---|---|---|---|---|
| 1. Fresh idle (30 s) | 499 | 133 | 192 | 120 | 52 | 0 |
| 2a. After panels | 546 | 135 | 209 | 146 | 52 | 0 |
| 2b. After chat | 3,288 | 151 | 211 | 162 | 52 | 2,717 |
| 2c. After voice input | 4,044 | 143 | 908 | 129 | 146 | 2,717 |
| 2d. After voice output | 4,967 | 146 | 1,855 | 136 | 146 | 2,717 |
| 2e. After overlay/toast | 4,977 | 148 | 1,844 | 144 | 146 | 2,717 |
| 2f. After companion | 5,231 | 419 | 1,843 | 132 | 146 | 2,717 |
| 2g. After language switch | 5,244 | 369 | 1,848 | 165 | 145 | 2,717 |
| 4. Idle 30 s after use | 5,210 | 368 | 1,847 | 133 | 146 | 2,717 |
| 5. Idle +5 min | 643 | 159 | 213 | 131 | 145 | 0 |

### Stage 4, per process (run 2)

| Process | Private ws MB | Working set MB | Electron privateBytes MB |
|---|---|---|---|
| llama-server.exe (Qwen3.5 2B + vision) | 1,444 | 2,709 | (not Electron) |
| Renderer #toast: pop-up window, Kokoro voice | 869 | 936 | 1,011 |
| Renderer # (main window, Whisper small) | 746 | 822 | 804 |
| Main process (PaddleOCR kill-feed thread) | 269 | 368 | 347 |
| GPU | 65 | 132 | 99 |
| Renderer #overlay (in-game window, hidden) | 24 | 89 | 37 |
| Utility: network | 7 | 53 | 12 |
| Utility: audio | 6 | 93 | 11 |
| conhost.exe (llama-server's console) | 1 | 8 | (not Electron) |

Loaded at stage 4: the main model (qwen3.5-2b), the kill-feed reader, the pop-up window, and
Whisper in the main window's worker. Windows: #toast, #overlay and main, all hidden.
At stage 5 nothing is loaded and only the main window and #overlay are left, both hidden.

### Cross-check against Task Manager

Task Manager's private working set and Electron's `privateBytes` count different things.
`privateBytes` is committed private memory, part of which may not be in RAM, so it reads higher:

| Stage | Private ws, Electron's processes | Electron privateBytes | Electron working set |
|---|---|---|---|
| 1. Fresh idle | 163-169 | 276-282 | 494-500 |
| 4. Idle 30 s after use | 1,980-2,023 | 2,309-2,374 | 2,492-2,494 |
| 5. Idle +5 min | 162-214 | 336-337 | 601-653 |

None of these counts llama-server. The ~750 MB reported earlier for idle GameMate matches the
working-set or committed-memory numbers rather than Task Manager's Memory column. Working set
after use plus 5 minutes idle is 643 MB.

### What it shows

- **Stage 4 minus stage 1 is 3.26 GB.** This is not a leak: it is the models kept for 5 minutes
  after their last use, as designed. Five minutes later (stage 5) all of it is gone, and GameMate
  is back to within 15 MB of a fresh start.
- **What each feature costs while it is held:**
  - Local chat, llama-server: 1,445 MB.
  - Natural voice, Kokoro in the pop-up window: about 880 MB.
  - Speech input, Whisper small in the main window: about 700 MB.
  - Companion, PaddleOCR in the main process: about 265 MB.
  - Settings tabs, overlay, toast and the language switch: under 50 MB each.
- **llama-server is only GameMate's while GameMate runs:** it sits in a Windows job object that
  closes it whenever GameMate exits, even after a crash or a kill. It never outlives the app; no
  Ollama runner was used.

## After: models freed 30 seconds after their last use (commit ab10caf)

The new setting **Free the models' memory after** in Settings → Models, default 30 seconds,
replaces the fixed 5 minutes. It covers:

- the built-in engine, both the main model and the comment writer;
- Ollama, through `keep_alive`;
- Whisper;
- the pop-up window, and with it the natural voice;
- the kill-feed reader.

The Windows OCR helper (Rocket League) keeps its own 5 minutes; it is about 40 MB.

Same scenario, same PC, same settings, median of 3 runs. Private working set, MB.

| Stage | Before (5 min) | After (30 s) | Main | Renderers | GPU | Utility | External |
|---|---|---|---|---|---|---|---|
| 1. Fresh idle (30 s) | 167 | 164 | 47 | 59 | 54 | 7 | 0 |
| 2a. After panels | 208 | 205 | 48 | 69 | 76 | 7 | 0 |
| 2b. After chat | 1,670 | 1,691 | 56 | 72 | 78 | 7 | 1,477 |
| 2c. After voice input | 2,340 | 901 | 52 | 775 | 62 | 14 | 0 |
| 2d. After voice output | 3,232 | 1,088 | 53 | 959 | 62 | 13 | 0 |
| 2e. After overlay/toast | 3,229 | 1,091 | 54 | 951 | 67 | 13 | 0 |
| 2f. After companion | 3,479 | 475 | 323 | 75 | 63 | 13 | 0 |
| 2g. After language switch | 3,467 | 448 | 270 | 76 | 89 | 13 | 0 |
| **4. Idle 30 s after use** | **3,431** | **227** | 76 | 75 | 63 | 13 | 0 |
| 5. Idle +5 min | 182 | 207 | 58 | 72 | 62 | 13 | 0 |

Runs at stage 4: 227 / 226 / 230. Runs at stage 5: 207 / 132 / 208.
Working set at stage 4: 5,210 → 646 MB.

- **Each model now leaves within about 30 s of its last use:**
  - at 2c, llama-server has already stopped;
  - at 2f, the voices are gone;
  - at stage 4, only the kill-feed reader's leftovers remain in the main process (76 MB against
    47 MB at start).
- **Stage 4 minus stage 1 is +63 MB**, down from +3.26 GB.
- **In run 1, the AI engine started when the in-game window opened (2e)**, which explains
  2,204 MB in that run against 1,091 and 1,083 in the others. My best guess is a key press that
  reached the in-game window, which takes focus when it opens and starts the model at the first
  key press; this was not confirmed. Runs 2 and 3 did not do it.
- **Reloading costs time:** checked by hand, the engine started again in 3.1-5.3 s, and a whole
  answer with the wiki took about 9 s. Whisper and the natural voice loaded again on their next
  use and spoke or transcribed as before. With the wait set to 5 minutes, the engine was still
  loaded 40 s after an answer.
