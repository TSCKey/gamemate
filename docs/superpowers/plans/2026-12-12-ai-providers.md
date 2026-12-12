# AI providers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** OpenAI and OpenRouter beside Gemini, an ordered fallback, and web search with any engine.

**Architecture:** One OpenAI-style adapter in `llm.ts`; providers are data in `shared/providers.ts`. `engines.ts` builds an ordered list of engines that fit the question and `ipc/assistant.ts` walks it. Web search is a list of backends.

**Tech Stack:** TypeScript, Electron, React, Vitest; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-12-ai-providers-design.md`

## Global Constraints

- Everything that sends data off the PC is off until the player turns it on.
- Every text a player sees is in all eight `src/shared/i18n/*.json` files.
- Logs never contain questions, answers, queries or keys. Keys never reach a window.
- Local model last; "On this PC" never goes online; no fallback on 401/403.
- `npm run lint`, `npm run typecheck`, `npm test` pass at every commit.

## Review Focus

- An older message has the screenshot and the fallback can't see: it answers without the picture (Task 3).
- The connection drops mid-answer: the half answer is cleared and the next AI answers (Tasks 2, 3).
- The old Gemini key can't be decrypted right now: the file stays (Task 1).
- The player presses ■ during a fallback: nothing else is asked (Task 3).
- Google search fails with DuckDuckGo on: DuckDuckGo is asked for the same question (Task 4).

### Task 1: Providers, settings and keys

**Files:** Create `src/shared/providers.ts`, `tests/providers.test.ts`; modify `src/shared/types.ts`, `src/main/system/{settings,secrets}.ts`, `src/main/index.ts`, `src/main/ipc/app.ts`.

**Produces:** `CLOUD_PROVIDERS`, `CloudProvider`, `Capabilities`, `CloudModel`, `PROVIDERS[id].{name,baseUrl}`, `capabilitiesOf(id, model)`, `providerOn(settings, id)`, `cloudOrder(settings)`; `getKey(id)`, `hasKey(id)`, `setKey(id, key)`, `clearKey(id)`, `clearAllKeys()`.

- [ ] Failing tests: old settings keep consent date, model, Auto and web search; a patch for one provider leaves the others; withdrawing sends only that provider's jobs back to local; a partial or repeated order is completed; the old key file is migrated, kept when unreadable, and deleted with its consent.
- [ ] Implement, run `npx vitest run tests/providers.test.ts`, commit.

### Task 2: The adapter

**Files:** Create `src/main/ai/openAiFormat.ts` (moved from `llamaClient.ts`), `src/main/ai/openai.ts`, `tests/openai.test.ts`; modify `llm.ts`, `errors.ts`, `gemini.ts`.

**Produces:** `QuotaError(until, message)` in `errors.ts`; `chatWithProvider(engine, messages, options): Promise<LlmReply>`; `listProviderModels(id, key): Promise<CloudModel[]>`.

- [ ] Failing tests: body, headers and address per provider; images as data URLs; streamed text and tool calls in pieces, with ids sent back; OpenRouter comments and mid-stream errors; errors inside a 200; 429 with and without Retry-After, 402, 408, 5xx, network, silence and a cut stream unreachable; 401/403/404 not; schema refused once then remembered; ■ stops it.
- [ ] Implement, run the file and `tests/llamaClient.test.ts`, commit.

### Task 3: Ordered fallback

**Files:** Modify `engines.ts`, `ipc/assistant.ts`, `ipc/models.ts`, `ollamaClient.ts`, `geis/adapters/modelLook.ts`; create `src/main/ai/fallback.ts`, `tests/engine-chain.test.ts`.

**Produces:** `routeQuestion(question, hasImages, messages): Route` with `fallbacks: LlmEngine[]`; `engineFor(job, needs?)`; `askInOrder(route, ask, { signal, onRetry })`.

- [ ] Failing tests for each rule under "Which AI answers" and the pause after a `QuotaError`.
- [ ] Implement, commit.

### Task 4: Web search backends

**Files:** Create `src/main/ai/webSearch.ts`, `tests/web-backends.test.ts`; modify `assistant.ts`.

**Produces:** `WebSearchBackend { id, available(), search(request) }`, `searchInOrder(backends, request)`.

- [ ] Failing tests: Google works for an OpenRouter engine; DuckDuckGo is asked when Google fails; nothing is asked when neither is on. The existing search tests stay green.
- [ ] Implement, commit.

### Task 5: Windows, texts and legal documents

**Files:** Create `src/renderer/src/components/CloudProviders.tsx`, `tests/provider-panel.test.ts`; modify `AiPanel`, `ModelMenu`, `AnsweredByLabel`, `PrivacyPanel`, `ModelsPanel`, `SetupCard`, `App`, `Overlay`, `constants.ts`, preload, `links.ts`, `ipc/legal.ts`, the eight JSON files, `docs/**/{PRIVACY,TERMS}.md`, `README.md`, `SECURITY.md`, `CONTRIBUTING.md`.

- [ ] Failing tests: each provider's consent names who gets the data and its age rule; the legal texts in every language name OpenAI and OpenRouter; `TERMS_VERSION` is 4.
- [ ] Implement, look at the panel in the running app, run all checks, review the branch, commit.
