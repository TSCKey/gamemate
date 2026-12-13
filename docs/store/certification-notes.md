# Notes for certification (ready to paste)

For the **MSIX** submission. The EXE route's settings are in [exe-installer.md](exe-installer.md).

## Packages

Partner Center → Submission → **Packages**: upload `GameMate-<version>.appx` from the release
workflow's run (Actions → Release → the run for the tag → Artifacts →
`microsoft-store-package`, a zip with the package inside). Leave the package unsigned: the Store
signs it.

- **Device family:** Windows 10/11 Desktop only.
- **Architecture:** x64.
- **Languages:** read from the package (all eight).

## Restricted capability: runFullTrust

Partner Center asks why the package needs `runFullTrust`. Paste:

```
GameMate is a desktop (Win32/Electron) app packaged with the Desktop Bridge. It needs full trust to register its global keyboard shortcut (Alt + Space opens a small window over the game in front), to capture the screen when the user asks, to start its bundled local AI engine (llama.cpp, inside the package) as a separate process that listens only on 127.0.0.1, and to show its window over other apps. It does not install drivers or services and does not change system settings.
```

## Notes for certification

Partner Center → Submission → **Notes for certification**. Paste the text below (plain text,
under 2,000 characters):

```
GameMate is a desktop gaming companion. Thank you for testing it.

FIRST RUN: 1) Choose a language. 2) Read the privacy summary and the AI notice, tick "I am 16 or older..." and "I accept the Terms...", then Accept and continue. 3) An optional screen offers features (finding games, online lookups, voice, a natural voice, screenshots, tray). Nothing is ticked; "Remind me later" skips it.

ONE-TIME MODEL DOWNLOAD: To get AI answers, click "Download Qwen3.5 2B (1.9 GB)" on the main screen (or Settings > Models). It downloads model data (not code) from Hugging Face, checks the checksum, and then works offline. The AI engine itself is inside the package. Without a model, the app opens but cannot answer.

IN-GAME WINDOW: Press Alt + Space to open the small question window over the active app; Esc hides it. Over a game, the game must run in windowed or borderless mode: Windows does not allow drawing over exclusive fullscreen. You can test it over any app, such as Notepad.

OPT-IN ONLY: The microphone (Alt + V) and screenshots are off until turned on in Settings or on the optional first-run screen. Nothing is sent online before the Terms are accepted.

ONLINE AIS ARE OPTIONAL: Google Gemini, OpenAI and OpenRouter need the user's own API key, an age confirmation and consent in Settings > AI & online. No key is provided or needed to test; the local AI handles everything.

AI CONTENT: Answers come from AI models (local, or an online AI if enabled); a notice says they can be wrong and are not from game publishers. A built-in filter that cannot be turned off blocks sexual content, drugs, slurs, graphic gore and harm in everything an AI writes, and masks swear words. Under every answer, "Report this answer" opens an email to the developer (policy 11.16).

UPDATES: This version is updated by the Store only; it makes no update checks of its own (Settings > About GameMate says so).

CONTACT: TSCKey1@outlook.com
```

Check before pasting: "Download Qwen3.5 2B (1.9 GB)" and "Remind me later" must match the
version you submit.
