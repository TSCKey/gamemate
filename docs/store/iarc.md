# IARC age rating questionnaire: answers for GameMate

Partner Center → Submission → **Age ratings** runs the IARC questionnaire. Choose the category
**"App (not a game)"** (wording may differ: the non-game option). The questions change over time,
so the answers below are grouped by topic. Answer each question by what GameMate itself does, as
described here. If a question doesn't fit, prefer the answer that discloses more.

The age position these answers support, the same everywhere in GameMate:

- **GameMate:** 16 and older, or younger with a parent's or guardian's permission (Terms §3, the
  first-run box "I am 16 or older, or my parent or guardian agrees…", Privacy Policy §11).
- **Google Gemini and OpenRouter inside GameMate:** 18 and older only (Terms §3, Privacy Policy §11,
  and each one's consent box, "I'm 18 or older and agree to send this data to…").
- **OpenAI inside GameMate:** 18 and older, or with a parent's or guardian's permission (its consent
  box says so; OpenAI's own minimum age is 13).
- **GameMate is not made for children** and has no children's mode. GameMate's provider receives
  no personal data from anyone (there is no server, account or analytics).

The IARC rating describes content, not the minimum age in the Terms. If the rating comes out
lower than 16 (for example "PEGI 3" or "E"), the Terms' 16+ rule still applies. Don't change the
Terms to match the rating.

## Content the app contains

| Topic                                    | Answer                                                                                                                                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Violence, blood, gore                    | **No** in GameMate's own content. AI answers can describe in-game combat in words ("the boss hits hard, dodge left"), as a game guide would. No images or videos of violence are made by GameMate. |
| Fear / horror                            | No                                                                                                                                                                                                 |
| Sexual content, nudity                   | No                                                                                                                                                                                                 |
| Strong language / profanity              | No in GameMate's own content. AI output isn't filtered for words (see "Generative AI" below), and text from wikis is shown as written by their authors.                                            |
| Crude humour                             | No. The companion's "Humor" setting is light, kind teasing about game moments, never crude.                                                                                                        |
| Drugs, alcohol, tobacco                  | No                                                                                                                                                                                                 |
| Gambling, simulated gambling, loot boxes | No                                                                                                                                                                                                 |
| Discrimination / hate                    | No                                                                                                                                                                                                 |

## Interactivity

| Question                                                                        | Answer                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Users can interact with or send content to other users (chat, messaging, voice) | **No.** There are no accounts and no contact between users. The player talks only with an AI.                                                                                                                                                                                                                                                                                                                    |
| Users can chat with an AI / a bot                                               | **Yes.** The player types or speaks questions and gets AI answers (text, optionally read aloud). The companion also writes short comments about the game on its own when the player turns it on.                                                                                                                                                                                                                 |
| Generative AI that creates content                                              | **Yes: text and speech.** Text from AI models (a local model, or Google Gemini, OpenAI or OpenRouter if the player turns one on with their own key); speech is the same text read aloud by a voice that runs on the PC. **No AI images, video or music**, and no voice cloning. Every answer has a "Report this answer" link. The app says answers come from AI, can be wrong and aren't from the games' makers. |
| Shares the user's location                                                      | No                                                                                                                                                                                                                                                                                                                                                                                                               |
| Digital purchases, in-app purchases, ads                                        | No (free, no purchases, no advertising)                                                                                                                                                                                                                                                                                                                                                                          |
| Unrestricted internet / web browser                                             | **No general browser.** With online lookups on, GameMate shows text and pictures from game wikis and official news pages; with web search on, it shows a summary of search results (Google's through Gemini, or DuckDuckGo) and links. Links open in the user's own browser.                                                                                                                                     |
| Collects or shares personal data                                                | No data reaches GameMate's provider. Data goes to third parties only for features the user turns on (Google Gemini, OpenAI, OpenRouter; wikis and web search get the topic). See the Privacy Policy.                                                                                                                                                                                                             |
| User-generated content shown to others                                          | No                                                                                                                                                                                                                                                                                                                                                                                                               |

## Generative AI: what protects users today

Disclose this as it is; don't claim more (from a review of the code in December 2026):

- **Local model** (Qwen3.5, and the comment writer LFM2.5): GameMate's system prompt makes it a
  friendly game helper that keeps to game facts and doesn't invent them. The models have their
  makers' own safety training. **GameMate doesn't filter or moderate their output**, so a user who
  pushes can get answers outside games.
- **Google Gemini:** GameMate sends **no `safetySettings`**, so Google's default safety settings
  for the chosen model apply. Google documents that the defaults of recent models block less than
  older ones; GameMate adds nothing on top.
- **OpenAI and OpenRouter:** the model's own safety behaviour applies; GameMate adds nothing on top.
  With OpenRouter the player picks any model on offer, and some are less restricted than others.
- **Text from the web** (wikis, patch notes, search results) is cleaned of hidden characters and
  of text that tries to instruct the AI, and passed to the AI as quoted material
  (`src/main/ai/untrusted.ts`). This guards against prompt injection, not against harmful topics.
- **Report this answer** is under every answer: it opens an email to the developer with the question
  and answer, which the user sends. Companion comments have no such link; the support email is in the
  Terms and on the support page.

The gaps and possible fixes are listed in `docs/store/README.md` ("Open points").
