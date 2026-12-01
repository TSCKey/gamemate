# Notes for certification (ready to paste)

Partner Center → Submission → **Packages**:

- **Package URL:** the release asset URL for the version, as described in `docs/store/README.md`
  under "Installer URL".
- **Architecture:** x64.
- **Installer parameters:** `/S`. The installer is one-click and per-user. It needs no
  administrator rights and downloads nothing.
- **App type:** EXE.
- **Language:** all eight listed in the description.

Partner Center → Submission → **Notes for certification**. Paste the text below (plain text; it
is under 2,000 characters):

```
GameMate is a desktop gaming companion. Thank you for testing it.

INSTALL: Per-user, no administrator rights. Silent install: GameMate-Setup-<version>.exe /S. The installer downloads nothing; the AI engine is inside it.

FIRST RUN: 1) Choose a language. 2) Read the privacy summary and the AI notice, tick "I am 16 or older..." and "I accept the Terms...", then Accept and continue. 3) An optional screen offers features (finding games, online lookups, voice, a natural voice, screenshots, tray). Nothing is ticked; "Remind me later" skips it.

ONE-TIME MODEL DOWNLOAD: To get AI answers, click "Download Qwen3.5 2B (1.9 GB)" on the main screen (or Settings > Models). It downloads model data from Hugging Face, checks the checksum, and then works offline. Without a model, the app opens but cannot answer.

IN-GAME WINDOW: Press Alt + Space to open the small question window over the active app; Esc hides it. Over a game, the game must run in windowed or borderless mode: Windows does not allow drawing over exclusive fullscreen. You can test it over any app, such as Notepad.

OPT-IN ONLY: The microphone (Alt + V) and screenshots are off until turned on in Settings or on the optional first-run screen. Nothing is sent online before the Terms are accepted.

GEMINI IS OPTIONAL: Google Gemini (cloud AI) needs the user's own API key, an 18+ confirmation and consent in Settings > AI & online. No key is provided and none is needed to test; the local AI handles everything.

AI CONTENT: Answers come from AI models (local, or Gemini if enabled); a notice says they can be wrong and are not from game publishers. Each answer shows which AI wrote it.

UNINSTALL: Settings > Apps > Installed apps > GameMate > Uninstall, or silently: "%LOCALAPPDATA%\Programs\gamemate\Uninstall GameMate.exe" /S. User data in %APPDATA%\gamemate stays unless "Delete my data" (Settings > Privacy & legal) is used first.

CONTACT: TSCKey1@outlook.com
```

Check before pasting:

- The installer folder `%LOCALAPPDATA%\Programs\gamemate` and the uninstaller name are
  electron-builder's defaults for this configuration; confirm both after a test install.
- "Download Qwen3.5 2B (1.9 GB)" must match the button text of the version you submit.
