# Microsoft Store listing (ready to paste)

Partner Center → your app → **Store listings** → English. Plain text only: no HTML, no web
addresses in the descriptions. Field limits are Partner Center's as of December 2026; it shows
the count as you type.

## App name

**Game Mate** (reserved in December 2026, with the space). The package carries this name, so the
Store and the Start menu show "Game Mate"; the app calls itself GameMate.

- A name confusingly close to another app's can be rejected in certification.
- Check the trademark registers where you'll publish (for example EUIPO's eSearch and USPTO's
  search) for "GameMate" in class 9 (software). I couldn't check these.
- The name has no game titles or trademarks in it. Keep it that way: no "for Minecraft" and no
  "AI" keyword-stuffing in the name.

## Short description

A gaming companion that answers your questions while you play. Press Alt + Space over your game, ask in your own words, and get an answer from an AI that runs on your PC.

## Description

GameMate puts an AI assistant beside you while you play on Windows. Press Alt + Space in the middle of a game, type or say your question, and read the answer without leaving the game. Press Esc to get back to playing.

Runs on your PC
GameMate comes with its own AI engine. Download an AI model once from inside the app (from 1.9 GB) and GameMate answers on your PC, without an account, a subscription or fees per question, and also without an internet connection. A graphics card from any of the major makers helps; without one, GameMate uses the processor.

Help with the game in front of you
• Recognizes the games installed through the common PC game launchers, and the game you are playing.
• Looks at your screen when you ask, so you don't have to describe what you see. Screenshots are only taken when you turn this on.
• Reads your game's community wiki and official patch notes when you turn on online lookups, and shows the page and pictures it used.
• Knows the exact crafting recipes of a popular block-building game, and reads the mods of your modpack to answer about the items, recipes and machines you actually have.

Companion mode (optional)
Let GameMate watch your game and react like a friend beside you to wins, losses, close calls and big moments, as short text or voice. You choose how often it speaks up and how it sounds. Comments never take the keyboard or mouse away from your game.

Talk to it
Press Alt + V and ask out loud. Speech recognition and the natural voices run on your PC. The microphone is only used while you hold the shortcut, and only if you turn voice input on.

Your choice of AI
Use the AI that runs on your PC for everything, use models from your own Ollama installation, or turn on Google Gemini, OpenAI or OpenRouter with your own API key for smarter answers. Online AIs are off until you turn them on, and every answer shows which AI wrote it.

Eight languages
English, German, French, Arabic, Spanish, Portuguese (Brazil), Italian and Hindi. The AI answers in the language you ask in.

Private by default
No account, no advertising, no analytics. Features that send anything to other services are off until you turn them on, and Delete my data removes everything GameMate stored on your PC.

Good to know
• GameMate uses live generative AI: answers are written by AI models and can be wrong. They don't come from the makers of your games. A filter keeps out swearing, sexual content and drugs; report a bad answer with "Report this answer" below it.
• The in-game window appears over games in windowed or borderless mode. Windows doesn't let other apps draw over exclusive fullscreen.
• Some competitive online games don't allow outside help during matches. Check your game's rules.
• GameMate is free and open source under the GNU General Public License v3.

GameMate is not affiliated with, endorsed by or sponsored by any game publisher, including Mojang and Microsoft.

## What's new in this version

Use the English patch notes of the version you submit (`src/shared/patchNotes/<version>/en.md`),
shortened to plain text without links.

## Product features (up to 20, each short)

- Ask questions over your game with Alt + Space
- AI that runs on your PC, also offline
- Looks at your screen when you ask
- Reads your game's wiki and patch notes (optional)
- Exact crafting recipes and modpack answers
- Optional companion that reacts to your game
- Voice questions and spoken answers, on your PC
- Optional Gemini, OpenAI or OpenRouter with your own API key
- Eight languages
- No account, no ads, no tracking

## Category

- **Category: Utilities & tools.** GameMate is a helper that runs beside games, not a game
  itself, so "Games" categories don't fit.
- **Alternative: Entertainment.** Use it if certification or the owner prefers it.

## Search terms (up to 7)

1. gaming assistant
2. game companion
3. AI companion
4. game overlay
5. local AI
6. voice assistant
7. game wiki

None of them is a game title, a publisher's name or another app's name.

## Screenshots

Partner Center needs at least one screenshot for desktop; take 4 to 6. Use 1920 × 1080 PNG (at
least 1366 × 768), with Windows set to 100 % scaling and the app in English, from an isolated
copy (`--user-data-dir`) so no personal data shows.

**No game footage, game titles, logos or game icons in any screenshot.** Put GameMate's windows
over a plain desktop wallpaper or a picture you own the rights to. In the game picker and the
answers, use a game you added yourself under a neutral name (for example a test program added
with "Add a game that's running…" and renamed), and questions that don't name a real game.

1. **Ask over your game.** The Alt + Space window over a neutral background, with a short
   question and its answer, and the "On this PC" label.
2. **Chat window.** A longer conversation with a step-by-step answer.
3. **Models.** Settings → Models with the three models and one downloaded ("works offline").
4. **Your choice of AI.** Settings → AI & online, with the AI notice at the top and the online AIs off.
5. **Companion.** Settings → Companion with the modes and how often it comments.
6. **Privacy.** The first-run screen: the privacy summary, the AI notice and the Terms boxes.

Don't show an API key, your Windows user name, other apps' windows, or the crafting grid
with real item icons (those pictures come from a game's wiki).

## Other listing fields

- **Copyright and trademark info:** © 2026 Omar Abulebda. GameMate is free software under the
  GNU General Public License v3.0 or later.
- **Privacy policy URL:** see `docs/store/README.md` (Public pages).
- **Website / Support contact:** the support page URL (Public pages), or TSCKey1@outlook.com.
- **System requirements (shown on the listing):** Windows 10 or 11, 64-bit; 2 to 7 GB of free
  disk space for an AI model; a graphics card with Vulkan support recommended (without one,
  GameMate uses the processor, which is slower). Fill in memory only after measuring it: the RAM
  scenario in `docs/perf/` is the place to take figures from.
