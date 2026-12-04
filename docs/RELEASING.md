# Releasing GameMate (and how it updates itself)

Installed copies of GameMate update themselves from this repository's GitHub Releases. This page
says how a release has to be published for that to work, and what the app does with it.

## Publishing a release

1. Raise `version` in `package.json` (and `package-lock.json`). It must be **higher** than every
   earlier release: GameMate never installs an older or equal version. GameMate is in beta, so
   versions are `0.x.y`.
2. Write the patch notes in all eight languages: `src/shared/patchNotes/<version>/<language>.md`
   (`en`, `de`, `fr`, `ar`, `es`, `pt`, `it`, `hi`). `npm test` checks they're all there.
   - The English file becomes the release text on GitHub.
   - The update notice in older installs reads these files **at the version's tag** (from
     `https://raw.githubusercontent.com/TSCKey/gamemate/v<version>/src/shared/patchNotes/<version>/<language>.md`),
     so they must be committed before tagging, and the tag must be exactly `v<version>`.
3. Commit, then tag and push the tag:

   ```powershell
   git tag -a v0.6.0 -m "GameMate 0.6.0"
   ```

   ```powershell
   git push origin v0.6.0
   ```

4. `.github/workflows/release.yml` runs on the tag. It checks the tag matches `package.json`, runs
   the tests, puts the pinned AI engine into the build (`npm run engine`: llama.cpp from
   `scripts/engine/manifest.json`, the zip and every file checked against their SHA-256), builds
   the installer (signed, once [code signing](CODE-SIGNING.md) is set up) and publishes a release titled `GameMate <version>` with:
   - `GameMate-Setup-<version>.exe`: the installer, also what updates download;
   - `GameMate-Setup-<version>.exe.blockmap`: lets an update download only the changed parts;
   - `latest.yml`: the newest version, the installer's file name, size and **sha512**, and the
     release date. Without it, installs don't see the release at all.

Things that break updates:

- **A draft or pre-release.** GameMate only looks at full releases (`releaseType: release` in
  `electron-builder.yml`, and the app doesn't accept pre-releases).
- **Replacing the installer without `latest.yml`, or the other way round.** The sha512 in
  `latest.yml` must match the `.exe`; otherwise every download is rejected as damaged.

A published installer is **never replaced**: the Microsoft Store listing and installed copies rely
on `https://github.com/TSCKey/gamemate/releases/download/v<version>/GameMate-Setup-<version>.exe`
always giving the same file. Re-running the workflow for a tag (Actions → Release → Run workflow)
only uploads files the release doesn't have yet and refreshes the release text. To fix a bad
release, publish a new version. Turn on GitHub's **immutable releases** (Settings → General →
Releases) so that not even a person with write access can swap a published file.

- **Deleting a release's files**, renaming the repository, or changing `publish` in
  `electron-builder.yml`. Installed copies keep asking the repository they were built for.
- **Going back to a lower version.** To undo a bad release, publish a new, higher version.
  Installs of the old 1.x builds can't update to 0.x for the same reason; they need the
  installer from the release page.

## The Microsoft Store package

The same workflow also builds the Store's package (`GameMate-<version>.appx`) once
`build/store-identity.json` has Partner Center's product identity. It isn't attached to the
release: download it from the run's artifacts (`microsoft-store-package`) and upload it in
Partner Center, which signs it. The Store version doesn't update itself; the Store updates it.
See [store/README.md](store/README.md).

## What an installed GameMate does

- **Checking.** About 10 seconds after it starts (never delaying start-up), then every 6 hours,
  once the player has accepted the Terms and while **Check for updates automatically** is on
  (Settings → About GameMate). A copy run from source (`npm start`, `electron-vite
dev`) never checks. Only one check runs at a time. It asks github.com for the releases feed,
  the latest release and its `latest.yml`; these are GitHub's web addresses, not its REST API, so
  the API's 60-requests-an-hour limit doesn't apply. If GitHub answers "too many requests",
  GameMate waits an hour (then 2, 4… up to 12), and remembers that across restarts. Offline, it
  says nothing and tries again in 30 minutes.
- **Telling the player.** When a newer version is found, a notice in GameMate's own window (above
  the message box; never over a game) shows the version, the release's title and date, the start
  of its notes, the notes of any versions skipped in between, a link to the release page, and
  **Download** / **Later**. The notes are the published patch notes in the player's language
  (English where a version isn't translated, then the release text from GitHub). **Later** hides
  the notice for that version; it comes back for a newer one, and once more when the download is
  ready to install.
- **Downloading.** Only when the player presses **Download**, or by itself with **Download updates
  automatically** on (off by default; an automatic download waits while a game is in front).
  electron-updater downloads the installer over HTTPS, uses the blockmap when it can, and checks
  the file against the sha512 in `latest.yml`; a file that doesn't match is deleted and the
  player is told the download was damaged. A dropped connection is retried 3 times (after 5, 20
  and 60 seconds).
- **Installing.** Only when the player presses **Restart and update**, or when they quit GameMate
  (the installer then runs silently, without starting GameMate). Nothing restarts on its own.
  The one-click, per-user installer replaces the program files only; the player's data in
  `%APPDATA%\GameMate` (settings, the encrypted Gemini key, downloaded models and voices) isn't
  touched.
- **Logs.** One line per check or download, with the error's code and first line; web addresses
  are written without their query strings. GameMate sends no tokens for updates.

GameMate keeps what it needs between runs (when it last checked, the notice the player closed,
GitHub's wait) in `updates.json` in its data folder; **Delete my data** removes it.

## Code signing

See [CODE-SIGNING.md](CODE-SIGNING.md). Once the release workflow signs, every installed copy
built by it refuses an update that isn't signed by the same publisher (`publisherName` in the
app's `app-update.yml`), on top of the sha512 check. Changing the publisher later stops those
copies from updating, so pick the signing service before the first signed release.

## Not built: a beta channel

There are no beta (pre-release) builds, so there is no beta channel setting. If there ever are,
they'd be published as GitHub pre-releases with versions like `0.7.0-beta.1`, and a setting would
turn on electron-updater's `allowPrerelease` (and a `beta` channel file, `beta.yml`) for players
who opt in. The release workflow would need to build those files too.

## Testing an update by hand

The update logic is covered by `tests/self-update.test.ts` (with a fake updater and feed).

To see the notice and Settings → About GameMate in a copy run from source, start it with a
pretend update (`src/main/system/fakeUpdater.ts`; an installed GameMate ignores this). GameMate
then pretends 0.4.0 is installed and finds 0.5.1, with the real 0.5.0 and 0.5.1 patch notes from
GitHub. Nothing is downloaded or installed: the download is a timer.

```powershell
$env:GAMEMATE_FAKE_UPDATE = '1'; npx.cmd electron-vite dev -- --user-data-dir="$env:TEMP\gamemate-update-test"
```

Use `drop` instead of `1` for a download that breaks off twice and then finishes, `corrupt` for
one that fails the checksum check, or `offline` for no connection.

A real update can only be tried with packaged builds:

1. Build and install an older version (for example, set `version` to `0.5.0` locally and run
   `npm run build` and `npx electron-builder --win --publish never`, then run the installer in
   `dist`).
2. Start it, let it find the newest published release, download it and restart.
3. Check that it starts as the new version and that settings, the Gemini key (Settings → AI) and
   downloaded models and voices are still there.
