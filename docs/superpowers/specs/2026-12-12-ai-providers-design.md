# More AI providers: OpenAI and OpenRouter

## Intent

Players can use other online AIs than Gemini with their own keys, another AI answers when one
can't, and web search doesn't depend on Gemini.

**Goals:** OpenAI and OpenRouter beside Gemini; an ordered fallback; web search that works with every
engine; existing players keep their Gemini key, consent, model and choices.

**Non-goals:** custom server addresses (the Privacy Policy couldn't name who receives the data), paid
search companies, native reasoning settings, showing costs.

**Never:** sending anything to a provider the player hasn't agreed to; going online when the player
chose "On this PC"; losing the saved Gemini key; falling over to another AI on a rejected key.

## Approaches considered

1. **One OpenAI-style adapter in the existing `llm.ts`, with the provider as data** (chosen): both
   providers speak Chat Completions, so only the address, key, model list and a few body fields differ.
2. An adapter per provider: duplicates streaming and error handling.
3. An SDK (OpenAI's or the Vercel AI SDK): a second abstraction beside `LlmMessage`, which the
   request rules out.

## Design

- **Engines.** `LlmEngine` = `{ provider, providerId, model, apiKey?, baseUrl?, capabilities }`.
  `provider` is the adapter (`builtin`, `ollama`, `gemini`, `openai`), `providerId` who runs it
  (`builtin`, `ollama`, `gemini`, `openai`, `openrouter`). Capabilities: `vision`, `tools`,
  `jsonSchema`, `streaming`. OpenRouter lists them per model; OpenAI doesn't, so they come from the
  model's name; Ollama's come from its own model details.
- **Settings.** `providers[id] = { consent, enabled, model, capabilities }` replaces `geminiConsent`
  and `geminiModel`. `providerOrder` is the order of the online AIs; the local model is always last.
  A provider is usable when it is agreed to, switched on and has a model and a key.
- **Which AI answers.**
  - _On this PC_: only the local model.
  - _A provider_: that one, then the other usable ones in order, then the local model.
  - _Auto_: `router.ts` decides as today. Online questions: the online AIs in order, then local. Quick
    ones: local, then the online AIs in order.
  - A question with a screenshot only goes to engines that can see. If none can, GameMate says so.
  - The companion stays on the AI chosen for it: its screenshots are never sent to a second company.
- **Errors.** 429, 402 (no credit; our call, the same situation as OpenAI's billing 429), 408, 5xx,
  timeouts, silence and lost connections are `UnreachableError` (`QuotaError` for 429/402, with the
  time from `Retry-After`). 401, 403 and other 4xx are plain errors. After a `QuotaError` the engine is
  skipped until then, at most 15 minutes, while another one can answer.
- **OpenAI requests:** `store: false`, `reasoning_effort: low` on reasoning models.
  **OpenRouter requests:** `provider.data_collection: "deny"` (only model companies that don't collect
  the data; our call), `reasoning.effort: low`, no site or app name headers.
- **Structured replies:** `json_schema`; a model that refuses it gets the schema in the prompt and its
  JSON is cut out of the reply.
- **Keys:** `key-<provider>.bin`, each DPAPI-encrypted. `gemini-key.bin` is copied, read back and
  compared before it is deleted; if that fails it stays in use. Withdrawing a consent deletes that key.
- **Web search:** one interface with two backends, Google (through Gemini) and DuckDuckGo. The first
  one available is asked; if it fails, the next one is.
- **Legal:** consent per provider, the first-run summary, Privacy Policy and Terms in eight languages.
  Both become version 4, so players accept them again. OpenRouter: 18 or older. OpenAI: 18, or with a
  parent's or guardian's permission.

Facts about the APIs and terms were read on 12 December 2026 from developers.openai.com,
openai.com/policies, openrouter.ai/docs, openrouter.ai/terms and openrouter.ai/privacy.
