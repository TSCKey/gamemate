# Setup guides and answers read aloud only: plan

**Goal:** a ? guide beside every AI setup, and a setting that reads in-game answers aloud with no window.

**Spec:** docs/superpowers/specs/2026-12-13-guides-and-aloud-design.md

**Constraints:** every text in all eight languages; no hard-coded text in the windows; built in this
session, on branch `guides-aloud`; tag `checkpoint-2026-12-13-before-guides-aloud`.

## Review focus

- The shortcut pressed while a companion comment is spoken must not be swallowed.
- The voice fails while reading: the window opens with the answer.
- The shortcut pressed twice while the microphone is opening: one recording.
- The window open but not focused (the player clicked the game): the voice shortcut takes no focus.
- Esc while listening: no "nothing heard" sound.

## Tasks

- [x] 1. `Settings.answersAloudOnly: boolean` (default false). Test: companion-settings.
- [x] 2. `src/main/voice/aloud.ts`: `chosenVoice(settings)`, `canReadAloud(settings)`,
      `readingStarted(answer: boolean)`, `readingAnswer()`, `stopReadingAnswer()`,
      `readingDone(failed)` (true when an answer wasn't heard). `voice:speak` takes
      `{ answer?, comment? }`. Test: voice-speak.
- [x] 3. `toggleOverlay` sends `overlay:listen-quietly` instead of showing the window; `showOverlay()`
      behind `overlay:show`. Test: overlay-window.
- [x] 4. `voice/cues.ts`, `recordQuestion(onLevel, onOpen)`, `useVoiceInput(settings, onText, onEvent)`,
      `aloudProblem(settings, models)`; the in-game window uses them. Test: aloud-only.
- [x] 5. The switch in General. Test: aloud-only.
- [x] 6. `SetupGuide.tsx` with `GuideButton({ id })`, `Section`'s `guide` prop. Test: setup-guides.
- [x] 7. Eight languages, README, all checks, the running app.
