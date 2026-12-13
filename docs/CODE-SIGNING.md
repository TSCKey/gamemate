# Code signing GameMate

> **Not needed for the Microsoft Store.** GameMate goes into the Store as an MSIX package, which
> Microsoft signs (see [store/README.md](store/README.md)). This page is about signing the
> installer on GitHub: it removes Windows' "unknown publisher" warning there, and it's required
> only for the Store's other route, an EXE submission ([store/exe-installer.md](store/exe-installer.md)).

The Microsoft Store takes GameMate as an EXE installer only if the installer, and the programs
in it, are signed with a certificate that chains to the
[Microsoft Trusted Root Program](https://learn.microsoft.com/security/trusted-root/participants-list).
Self-signed certificates are rejected. Microsoft doesn't sign EXE installers for you.

Signing also removes Windows' "Windows protected your PC" warning over time, and lets installed
copies refuse an update that wasn't signed by GameMate's publisher (see [RELEASING.md](RELEASING.md)).

No certificate, key, password or token ever goes into this repository. The release workflow gets
what it needs from the repository's **secrets** and **variables** on GitHub.

## Which service

| Service                                                                                                    | Cost                 | Who can get it                                                                                                    | Publisher shown             | Signs in CI         |
| ---------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------- |
| [SignPath Foundation](https://signpath.org/)                                                               | Free for open source | OSI-licensed projects that build in public CI and meet its [terms](https://signpath.org/terms)                    | **SignPath Foundation**     | Yes (GitHub Action) |
| [Azure Artifact Signing](https://azure.microsoft.com/products/artifact-signing) (formerly Trusted Signing) | About US$10 a month  | Organisations in the USA, Canada, the EU and the UK; **individuals only in the USA and Canada** (as of late 2026) | Your name or your company's | Yes                 |
| An open-source code-signing certificate from a CA (for example Certum, with its cloud key "SimplySign")    | About €25–70 a year  | Individuals, after an identity check                                                                              | Your name                   | Hard (manual login) |

**Default chosen for GameMate: SignPath Foundation.** It's free, it works for an individual
maintainer outside North America, and it signs in GitHub Actions without the key ever leaving
SignPath. `.github/workflows/release.yml` is set up for it.

What to know before choosing it:

- The certificate is SignPath Foundation's, so Windows and the Store show **SignPath Foundation**
  as the publisher, not GameMate or your name.
- The Foundation signs **only the project's own programs**. Programs from other projects that
  GameMate ships stay unsigned (SignPath's terms allow shipping them unsigned inside a signed
  installer): llama.cpp's `llama-server.exe` and its DLLs, Electron's DLLs, koffi's native module,
  `elevate.exe`, and the NSIS plugin DLLs and uninstaller inside the installer. The Store's
  certification may warn about, or reject, unsigned programs inside an installer. Microsoft's own
  pages disagree on whether that is "highly recommended" or required. With your own certificate
  (Azure or a CA), electron-builder signs every program it packs, `llama-server.exe` included.
- Every release needs a person to approve the signing request in SignPath (the Foundation's rule),
  and everyone on the project must use multi-factor authentication on GitHub and SignPath.
- The project must publish a code signing policy that names SignPath (a template is below).

## What you do (the maintainer): SignPath Foundation

1. Turn on two-factor authentication for your GitHub account, if it isn't on yet.
2. Apply at [signpath.org](https://signpath.org/) ("Apply" / the open-source application form) with:
   - the repository `https://github.com/TSCKey/gamemate`;
   - the license: GPL-3.0-or-later;
   - the build: GitHub Actions, `.github/workflows/release.yml`;
   - what is signed: `GameMate.exe` and `GameMate-Setup-<version>.exe`.
3. When accepted, in SignPath:
   - connect the GitHub repository as a **trusted build system** (SignPath's GitHub integration);
   - create the project with the slug `gamemate`;
   - create the artifact configurations `app` and `installer` from the files in
     `.signpath/artifact-configurations/`;
   - create the signing policy `release-signing` with the Foundation's certificate, requiring
     approval by you;
   - create an API token for a CI user that may submit signing requests to that policy.
4. On GitHub (Settings → Secrets and variables → Actions):
   - **Secret** `SIGNPATH_API_TOKEN`: the API token from step 3;
   - **Variable** `SIGNPATH_ORGANIZATION_ID`: your SignPath organisation ID.

   With the variable set, the next release tag is built and signed. Without it, releases are
   built unsigned as before.

5. Publish the code signing policy (for example on the GitHub Pages site, next to the privacy
   policy; see `docs/store/`):

   > Free code signing provided by SignPath.io, certificate by SignPath Foundation.
   >
   > - Committers and reviewers: the members of the TSCKey/gamemate repository.
   > - Approvers: Omar Abulebda.
   > - Only files built by `.github/workflows/release.yml` from this repository's tagged source
   >   are signed. Programs from other projects that GameMate ships (llama.cpp, Electron's
   >   libraries) keep their own publishers' signatures, or none.
   > - Privacy: GameMate doesn't transfer information to networked systems unless the player turns
   >   the feature on (see the privacy policy).

6. Edit `.github/release-install-note.md`: remove the "isn't code-signed yet" sentence from the
   first signed release on.

The SignPath step names in the workflow (`signpath/github-action-submit-signing-request@v1` and
its inputs) follow SignPath's documentation as of December 2026. Check them against
[SignPath's GitHub Actions docs](https://docs.signpath.io/trusted-build-systems/github) when you
set the project up.

## If you choose Azure Artifact Signing or your own certificate instead

- **Azure Artifact Signing**: create an Artifact Signing account and a certificate profile, pass
  identity validation, and give a GitHub OIDC app registration the "Artifact Signing Certificate
  Profile Signer" role. Then replace the SignPath steps with one `electron-builder --win` step and
  add to `electron-builder.yml`:

  ```yaml
  win:
    azureSignOptions:
      publisherName: <the name on your certificate>
      endpoint: https://<region>.codesigning.azure.net
      codeSigningAccountName: <account>
      certificateProfileName: <profile>
  ```

  with `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET` (or OIDC) as secrets.
  electron-builder then signs every program and the installer, and writes the publisher name into
  `app-update.yml` itself, so `write-app-update-yml.mjs` and `refresh-latest-yml.mjs` aren't
  needed. Change `PUBLISHER` in the workflow to the same name.

- **A CA certificate on your PC** (such as Certum's SimplySign): sign locally with
  `electron-builder --win` and `win.signtoolOptions.certificateSha1` set to the certificate's
  thumbprint, then upload the files to the release by hand. CI can't log in to a cloud key that
  needs your phone.

## Checking a signed release

On any Windows PC with the Windows SDK:

```powershell
signtool verify /pa /tw /v GameMate-Setup-0.6.0.exe
```

```powershell
Get-AuthenticodeSignature GameMate-Setup-0.6.0.exe | Format-List Status, SignerCertificate, TimeStamperCertificate
```

`Status` must be `Valid`, the signer the publisher above, and there must be a timestamp (so the
signature stays valid after the certificate expires). The release workflow runs the same check on
the installer and `GameMate.exe`, and stops before publishing if it fails.
