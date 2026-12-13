# Alternative: the Store's EXE route

GameMate is submitted to the Microsoft Store as an **MSIX package** (see [README.md](README.md)):
Microsoft signs it, and no certificate is needed. This page keeps what the other route needs,
where Partner Center points at the signed installer on GitHub instead. Use it only if the MSIX
route doesn't work out. It needs a code-signing certificate ([../CODE-SIGNING.md](../CODE-SIGNING.md)).

The EXE route keeps GameMate's own updater; the MSIX route leaves updates to the Store.

## Installer URL

Every release has a stable, immutable HTTPS address on GitHub:

```
https://github.com/TSCKey/gamemate/releases/download/v<version>/GameMate-Setup-<version>.exe
```

- It redirects to GitHub's download servers over HTTPS; Partner Center follows redirects.
- The release workflow never replaces a file a release already has. To fix a release, publish a
  new version and submit its URL.
- Turn on **immutable releases** in the repository settings (Settings → General → Releases), so
  nobody can swap the file by hand either.
- The installer is about **221 MB** (0.5.2 was 202 MB; the AI engine adds about 19 MB).

## Package settings and notes for certification

Partner Center → Submission → **Packages**:

- **Package URL:** the release asset URL for the version (Installer URL, above).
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

ONLINE AIS ARE OPTIONAL: Google Gemini, OpenAI and OpenRouter need the user's own API key, an age confirmation and consent in Settings > AI & online. No key is provided or needed to test; the local AI handles everything.

AI CONTENT: Answers come from AI models (local, or an online AI if enabled); a notice says they can be wrong and are not from game publishers. Under every answer, "Report this answer" opens an email to the developer (policy 11.16).

UNINSTALL: Settings > Apps > Installed apps > GameMate > Uninstall, or silently: "%LOCALAPPDATA%\Programs\gamemate\Uninstall GameMate.exe" /S. User data in %APPDATA%\gamemate stays unless "Delete my data" (Settings > Privacy & legal) is used first.

CONTACT: TSCKey1@outlook.com
```

Check before pasting:

- The installer folder `%LOCALAPPDATA%\Programs\gamemate` and the uninstaller name are
  electron-builder's defaults for this configuration; confirm both after a test install.
- "Download Qwen3.5 2B (1.9 GB)" must match the button text of the version you submit.

## Testing the EXE on a clean PC

In a Windows 10 or 11 VM (or a PC without GameMate), signed in as a standard user:

1. **Offline install:** disconnect the network. Run `GameMate-Setup-<version>.exe /S` from a
   terminal and wait for it to return. Check that no window or prompt appeared (no UAC prompt),
   and that `%LOCALAPPDATA%\Programs\gamemate\GameMate.exe` and
   `%LOCALAPPDATA%\Programs\gamemate\resources\engine\llama-server.exe` exist. The desktop and
   Start menu have a GameMate shortcut, nothing else.
2. **Launch offline:** start GameMate. The language screen, then the Terms screen with the AI
   notice appear. Accept. Nothing should try to go online before this (optional: watch with
   Resource Monitor → Network).
3. **Engine runs offline:** `"%LOCALAPPDATA%\Programs\gamemate\resources\engine\llama-server.exe" --version`
   prints `version: … (build 11960, …)`.
4. **Online:** reconnect. Download Qwen3.5 2B from the main screen (1.9 GB). Ask a question in the
   chat; then open Notepad, press Alt + Space and ask again: the answer shows "On this PC".
5. **Update check:** Settings → About GameMate → Check for updates. It reports "up to date" (or
   offers a newer release). In `%APPDATA%\gamemate\logs\main.log`, the check is logged.
6. **Signature:** in PowerShell, `Get-AuthenticodeSignature` on the installer and on
   `GameMate.exe` shows `Valid`.
7. **Silent uninstall:** quit GameMate (tray → Quit), then run
   `"%LOCALAPPDATA%\Programs\gamemate\Uninstall GameMate.exe" /S`. The program folder and the
   shortcuts are gone; `%APPDATA%\gamemate` remains (by design, see Privacy Policy §9).
