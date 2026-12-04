# GameMate in the Microsoft Store (MSIX package)

GameMate goes into the Microsoft Store as an **MSIX package** that you upload to Partner Center.
The Store signs it, installs it and keeps it up to date, so **no code-signing certificate is
needed**. The GitHub installer stays as it is, with its own updater, for people who don't use the
Store. Nothing here has been submitted.

| File                                                   | What it is                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| [listing.md](listing.md)                               | Name notes, descriptions, category, search terms, screenshot plan  |
| [certification-notes.md](certification-notes.md)       | Package upload, the runFullTrust reason and the notes for testers  |
| [iarc.md](iarc.md)                                     | Answers for the age rating questionnaire                           |
| [third-party-components.md](third-party-components.md) | Every bundled and downloaded component, its license, GPL facts     |
| [support-page.md](support-page.md)                     | Draft of the public support page                                   |
| [exe-installer.md](exe-installer.md)                   | The other route (signed EXE from GitHub), kept in case it's needed |

## How the Store version differs

- **Built by** `npm run build:store` (or the release workflow, once the identity below is filled
  in) as `dist/GameMate-<version>.appx`, about 284 MB. The AI engine is inside, as in the
  installer.
- **Updates come from the Store.** GameMate's own update checks are off in the Store version;
  Settings → About GameMate says "Updates come from the Microsoft Store."
- **Its data is private to the package.** Windows redirects what the Store version writes in
  `%APPDATA%` into the package's own folder, and removes it when GameMate is uninstalled. Data
  from an earlier GitHub install stays visible to it, and isn't removed.
- **Capabilities:** `runFullTrust` (it's a desktop app) and `microphone` (voice questions).
  Windows asks the player before the microphone is used the first time.
- **Version numbers:** the package's version is GameMate's with `.0` added (0.6.0 → 0.6.0.0).
  Every Store upload needs a higher version than the last.

## Store policies this relies on

Checked against Microsoft's pages in December 2026. Policy numbers change between versions of
the Microsoft Store Policies, so check the current text before submitting.

- **No dynamically included code** (10.2.2 in the version read): GameMate doesn't download its
  AI engine; it downloads only model and voice data, checked against fixed checksums.
- **Updates through the Store:** a Store app doesn't update itself. GameMate's updater is off in
  the package.
- **Restricted capabilities** need a reason in Partner Center (certification-notes.md has it).
- **Generative AI** (11.16 as given in the task; not verified against the current policy text):
  the app says answers come from AI and can be wrong (first-run screen and Settings → AI &
  online), and IARC is told about the AI chat.
- **Children's data** (10.5.8 as given in the task; not verified): GameMate is 16+ (or younger
  with a guardian's permission), not made for children, and its provider receives no data.

## Product identity

When you reserve the name, Partner Center gives the package its identity (Apps and games →
GameMate → Product management → **Product identity**). Copy these three values into
`build/store-identity.json` and commit them (they're public: Windows shows them for every
installed package):

| Partner Center                          | store-identity.json    | Looks like                          |
| --------------------------------------- | ---------------------- | ----------------------------------- |
| Package/Identity/Name                   | `identityName`         | `12345TSCKey.GameMate`              |
| Package/Identity/Publisher              | `publisher`            | `CN=1A2B3C4D-…` (a GUID)            |
| Package/Properties/PublisherDisplayName | `publisherDisplayName` | `Omar Abulebda` (already filled in) |

Until they're filled in, `npm run build:store` stops with a message, and the release workflow
skips the package. `npm run build:store -- --test` builds one with test values for trying it on
your own PC.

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

GitHub Pages turns Markdown into pages with its default theme. These URLs change if the
repository is renamed or moved.

## License terms in the Store

Unless you give your own, Microsoft's Standard Application License Terms apply to a Store app.
GameMate is GPL-3.0: in Partner Center (Properties → License terms, or the listing's "Additional
license terms") you can state that GameMate is free software under the GNU GPL v3 and link the
Terms of Use and the source code. Whether the Store's terms and the GPL fit together is a legal
question (see third-party-components.md).

## What only the owner can do

1. **Developer account:** register at Partner Center (storedeveloper.microsoft.com) as an
   individual. Microsoft announced in 2025 that individual registration is free; check the
   current terms when you register. This needs ID verification.
2. **Reserve the name:** Partner Center → Apps and games → New product → **MSIX or PWA app** →
   "GameMate". Copy the product identity into `build/store-identity.json` (above).
3. **Run the certification kit** on the package (below). It needs administrator rights.
4. **Public pages:** publish the privacy policy and support page (above).
5. **Enter the listing:** paste listing.md and the IARC answers; upload the screenshots; set the
   privacy URL.
6. **Upload the package and submit**, after the checklist.

## Checking the package before uploading

Run Microsoft's Windows App Certification Kit (part of the Windows SDK) in a terminal opened
**as administrator**:

```powershell
& "${env:ProgramFiles(x86)}\Windows Kits\10\App Certification Kit\appcert.exe" test -appxpackagepath "$PWD\dist\GameMate-0.6.0.appx" -reportoutputpath "$PWD\dist\wack-report.xml"
```

The result is "PASSED" or "FAILED" at the top of the report (open the XML in a browser). Partner
Center runs the same checks after upload.

To try a test package on this PC (Developer Mode is on here):

1. `npm run build:store -- --test`
2. Unpack it with the SDK's makeappx (7-Zip loses a file):
   `makeappx unpack /p dist\GameMate-0.6.0.appx /d <empty folder> /o`
3. Delete `AppxBlockMap.xml` and `[Content_Types].xml` from that folder, then
   `Add-AppxPackage -Register <folder>\AppxManifest.xml`.
4. Start **GameMate** from the Start menu. It reads your real `%APPDATA%\gamemate` through
   Windows' merged view (settings, Gemini key, models), so quit your installed GameMate first.
5. Remove it with `Get-AppxPackage GameMate.LocalTest | Remove-AppxPackage`.

## Pre-submission checklist

- [ ] `build/store-identity.json` has Partner Center's values, and the package was built from the
      release tag (release workflow artifact).
- [ ] The certification kit passes on that package.
- [ ] A test install works: first start, model download, Alt + Space answer, "Updates come from
      the Microsoft Store." in Settings → About GameMate, uninstall from the Start menu.
- [ ] Windows Defender reports nothing for the package.
- [ ] Privacy policy and support pages are online and match the version's `docs/PRIVACY.md`.
- [ ] THIRD-PARTY-NOTICES.md lists every bundled package (flag 1 in
      third-party-components.md).
- [ ] Listing text, search terms and screenshots name no game, publisher or trademark (except
      the "not affiliated" line), and claim nothing the version doesn't do.
- [ ] IARC questionnaire answered from iarc.md.
- [ ] The translated Terms and Privacy Policy changes from December 2026 were reviewed by native
      speakers, or accepted as they are (the English text is binding).

## Open points

- **"Delete my data" in the Store version** wasn't tested: it should remove the package's own
  copy of the data. Data from an earlier GitHub install, which the Store version can see, may not
  be removable from inside the package.
- **The privacy summary on the first-run screen** says update checks ask GitHub, which the Store
  version doesn't do. The Privacy Policy is correct for both versions.
- **AI safety:** GameMate filters nothing in the local model's output and sends no
  `safetySettings` to Gemini (Google's defaults apply). There's no "report this answer" button.
  Possible fixes, each a product decision and not done here: send explicit Gemini safety
  settings; add a short safety rule to the system prompts; add a report link in the chat.
- **Translations:** the new AI notice, "Updates come from the Microsoft Store." and the
  legal-text changes in German, French, Arabic, Spanish, Portuguese, Italian and Hindi were
  written without a native speaker's review.
