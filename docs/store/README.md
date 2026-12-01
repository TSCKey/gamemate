# GameMate in the Microsoft Store (EXE installer)

What's needed to submit GameMate to the Microsoft Store as an **MSI/EXE app**: Partner Center
points at the installer on GitHub, and the Store installs it silently. Nothing here has been
submitted.

| File                                                   | What it is                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------------- |
| [listing.md](listing.md)                               | Name notes, descriptions, category, search terms, screenshot plan |
| [certification-notes.md](certification-notes.md)       | Package settings and the notes for the testers                    |
| [iarc.md](iarc.md)                                     | Answers for the age rating questionnaire                          |
| [third-party-components.md](third-party-components.md) | Every bundled and downloaded component, its license, GPL facts    |
| [support-page.md](support-page.md)                     | Draft of the public support page                                  |
| [../CODE-SIGNING.md](../CODE-SIGNING.md)               | Code signing: which service, the steps, how to check              |

## Store policies this relies on

Checked against Microsoft's pages in December 2026. Policy numbers change between versions of
the Microsoft Store Policies, so check the current text before submitting.

- **Signed installer** (10.2.9 in the version read): the installer and the programs in it signed
  with a certificate that chains to the Microsoft Trusted Root Program; no self-signed
  certificates. Microsoft doesn't sign EXEs for you. See CODE-SIGNING.md for what is and isn't
  signed.
- **Silent install** (10.2.9): the installer must install without any prompts with the
  parameters given in Partner Center. GameMate's: `/S`.
- **Versioned, unchanging URL**: the binary at the submitted URL must never change. Each version
  is a new URL.
- **No dynamically included code** (10.2.2 in the version read): GameMate no longer downloads its
  AI engine; it downloads only model and voice data.
- **Generative AI** (11.16 as given in the task; not verified against the current policy text):
  the app says answers come from AI and can be wrong (first-run screen and Settings → AI &
  online), and IARC is told about the AI chat.
- **Children's data** (10.5.8 as given in the task; not verified): GameMate is 16+ (or younger
  with a guardian's permission), not made for children, and its provider receives no data.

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

## Public pages (for the owner to publish)

The Store needs a privacy policy URL; a support URL is recommended. Proposal: **GitHub Pages**
from this repository.

1. Repository → Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/docs`.
2. The pages are then:
   - Privacy Policy: `https://tsckey.github.io/gamemate/PRIVACY.html`
   - Terms of Use: `https://tsckey.github.io/gamemate/TERMS.html`
   - Support: `https://tsckey.github.io/gamemate/store/support-page.html` (from
     [support-page.md](support-page.md); remove the "Draft…" lines at its top first)
   - Translations: `https://tsckey.github.io/gamemate/de/PRIVACY.html` and so on.
3. Open each address once to check it renders, then enter the privacy URL in Partner Center
   (App overview → Properties → Privacy policy URL) and the support URL in the listing.
4. If you sign with SignPath Foundation, publish the code signing policy from CODE-SIGNING.md
   the same way and link it from the README.

GitHub Pages turns Markdown into pages with its default theme. These URLs change if the
repository is renamed or moved.

## What only the owner can do

1. **Developer account:** register at Partner Center (storedeveloper.microsoft.com) as an
   individual. Microsoft announced in 2025 that individual registration is free; check the
   current terms when you register. This needs ID verification.
2. **Code signing:** apply to SignPath Foundation (or choose another service) and set the
   secret and variable (CODE-SIGNING.md). Then tag a release so it's built signed, and check it
   with `signtool verify /pa`.
3. **Clean-machine test:** run the checklist in "Testing on a clean PC" below in a VM or on a
   spare PC. This PC (Windows 11 Home) has no Windows Sandbox.
4. **Public pages:** publish the privacy policy and support page (above).
5. **Reserve the name and enter the listing:** Partner Center → New product → **MSI or EXE app**
   → reserve "GameMate"; paste listing.md, certification-notes.md and the IARC answers; upload
   the screenshots.
6. **Submit**, after the pre-submission checklist.

## Pre-submission checklist

- [ ] The version is released on GitHub, **signed**, and `signtool verify /pa /tw /v` passes for
      the installer and `GameMate.exe`.
- [ ] The installer URL is the versioned GitHub release URL, and immutable releases are on.
- [ ] Clean-PC test passed: silent install, offline install, first start, model download,
      Alt + Space answer, update check, silent uninstall.
- [ ] Windows Defender and a second scanner report nothing for the signed installer.
- [ ] Privacy policy and support pages are online and match the version's `docs/PRIVACY.md`.
- [ ] THIRD-PARTY-NOTICES.md lists every bundled package (flag 1 in
      third-party-components.md).
- [ ] Listing text, search terms and screenshots name no game, publisher or trademark (except
      the "not affiliated" line), and claim nothing the version doesn't do.
- [ ] "Download Qwen3.5 2B (1.9 GB)" in the certification notes matches the app.
- [ ] IARC questionnaire answered from iarc.md.
- [ ] The translated Terms and Privacy Policy changes from 1 December 2026 were reviewed by native
      speakers, or accepted as they are (the English text is binding).

## Testing on a clean PC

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

## Open points

- **Unsigned third-party programs inside the installer** with SignPath Foundation: llama.cpp's
  files, Electron's DLLs, koffi, `elevate.exe`, the NSIS plugins and the uninstaller. The Store's
  checks may flag them. Own certificate (Azure or a CA) avoids this. See CODE-SIGNING.md.
- **AI safety:** GameMate filters nothing in the local model's output and sends no
  `safetySettings` to Gemini (Google's defaults apply). There's no "report this answer" button.
  Possible fixes, each a product decision and not done here: send explicit Gemini safety
  settings; add a short safety rule to the system prompts; add a report link in the chat.
- **Translations:** the new AI notice and the legal-text changes in German, French, Arabic,
  Spanish, Portuguese, Italian and Hindi were written without a native speaker's review.
