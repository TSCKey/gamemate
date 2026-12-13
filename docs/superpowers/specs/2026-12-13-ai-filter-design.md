# AI content filter: design and plan

Approved in chat on 13 December 2026 ("Yes, build it").

**Why:** the Store's age rating form asks whether the app can contain sexual content, offensive
language or drugs. GameMate filtered nothing, so "No" wasn't true.

**Goals:** "No" is a fair answer to those three; normal game talk stays untouched; works offline and
with every AI; eight languages; no setting to turn it off.
**Not goals:** catching every clever wording (the "Report this answer" link stays); checking wiki
pictures; hiding fighting (the form gets "Yes, text only" for violence).

## Approaches

1. Only tell the AI to behave: quick, but the AI can ignore it.
2. **Rules plus a word filter (picked):** instant, offline, the same for every AI; can miss wording.
3. A second AI that checks answers: catches more; another download, slower, uses the graphics card.

## What it does

- Allowed: fighting, weapons, bosses, potions, bombs in games.
- Blocked: sexual content, slurs, drugs, graphic gore, help with hurting real people or oneself.
- Swear words become `***`. A blocked answer is replaced by one fixed sentence; for self-harm, by one
  that points to help. A blocked answer loses its recipes, sources and pictures.
- A blocked question gets the same sentence without asking an AI.
- A comment with any of it, swear words included, is dropped: never shown or spoken.
- Event descriptions in the companion's log are checked as well.

## Plan

1. `src/main/ai/contentFilter.ts`: `checkText(text): { text; blocked }`, `streamedText(text)` (holds
   back the word being written), `SAFETY_RULE`, `blockedText(kind)`, `BlockedError`.
2. `ask()` in `assistant.ts` wraps every answer: the question, the text while written, the result.
   Generation stops as soon as something is blocked.
3. `commentator.ts` (comments), `observer.ts` (log), `reaction.ts` and `assistant.ts` (the rule).
4. `gemini.ts` sends `safetySettings`: the strictest level, except "dangerous content", which is one
   step lower so that fighting questions still get answers. A Gemini refusal shows the fixed sentence.
5. Texts in eight languages, Store drafts, then try it with the real local model.

## Review focus

- Innocent words: weeds, grass, assassin, "Ass" (German for ace), Pute, retard (French), pipe bomb.
- A blocked phrase arriving in pieces while the answer is written.
- Swear words in capitals, with accents, inflected, or next to punctuation.
- Auto mode must not hand a blocked question to the next AI.
- "How do I kill myself to respawn?" is a game question.
