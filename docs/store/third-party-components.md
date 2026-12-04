# What GameMate ships and downloads, and under which licenses

Checked on 1 December 2026 against `package.json`, `electron-builder.yml`, `resources/`, `vendor/`
and the download catalogs in `src/main/ai/localModels.ts` and `src/main/voice/voiceModels.ts`.
This is a list of facts for the maintainer, not legal advice.

## In the installer

| Component                                                                                   | Version             | License                                                     | Where in the install                                       | Notes                                                                                                                                                            |
| ------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GameMate                                                                                    | 0.5.x               | GPL-3.0-or-later                                            | everything else                                            | Own code.                                                                                                                                                        |
| Electron (Chromium, Node.js, V8, ffmpeg and more)                                           | 44.10.1             | MIT; Chromium's parts under their own licenses              | `GameMate.exe`, `*.dll`, `*.pak`, `LICENSES.chromium.html` | electron-builder ships `LICENSE.electron.txt` and `LICENSES.chromium.html` next to the app.                                                                      |
| **llama.cpp** (`llama-server.exe` and its DLLs)                                             | b11960 (8642541b2)  | MIT                                                         | `resources/engine/`                                        | New in this branch. Unmodified official Windows Vulkan build; file hashes in `scripts/engine/manifest.json`. MIT text in `resources/licenses/llama.cpp-MIT.txt`. |
| LLVM OpenMP runtime (`libomp.dll`)                                                          | from llama.cpp      | Apache-2.0 with LLVM Exceptions                             | `resources/engine/`                                        | Text in `resources/licenses/LLVM-OpenMP.txt`.                                                                                                                    |
| eSpeak NG (GameMate's WebAssembly build)                                                    | 1.52.0              | GPL-3.0-or-later                                            | inside `app.asar`                                          | Complete source and build script attached to every release since 0.4.0.                                                                                          |
| kokoro-js                                                                                   | 1.2.1               | Apache-2.0                                                  | inside `app.asar`                                          |                                                                                                                                                                  |
| phonemizer                                                                                  | 1.2.1               | Apache-2.0                                                  | inside `app.asar`                                          | Not yet in THIRD-PARTY-NOTICES.md (see below).                                                                                                                   |
| Transformers.js (`@huggingface/transformers`)                                               | 4.3.2               | Apache-2.0                                                  | inside `app.asar`                                          | Runs Whisper. Not yet in THIRD-PARTY-NOTICES.md.                                                                                                                 |
| ONNX Runtime Web (JS and WebAssembly)                                                       | 1.31.1              | MIT                                                         | `app.asar`, `resources/ort/`                               | Not yet in THIRD-PARTY-NOTICES.md.                                                                                                                               |
| React, React DOM, i18next, react-i18next, electron-updater, electron-log, @electron-toolkit | see `package.json`  | MIT                                                         | inside `app.asar`                                          | MIT requires the copyright notice with copies; the bundler drops most license comments.                                                                          |
| koffi                                                                                       | 3.3.3               | MIT                                                         | `app.asar.unpacked/node_modules/koffi/`                    | The package ships its LICENSE file.                                                                                                                              |
| Minecraft item and recipe data (PrismarineJS/minecraft-data)                                | bd8b5c6             | MIT                                                         | `resources/minecraft/*.json`                               | The data describes a Mojang game; item names are Mojang's. The listing keeps the "not affiliated with Mojang or Microsoft" line.                                 |
| GameMate's comment-writer adapters (LoRA)                                                   | v2 / v3             | **LFM Open License v1.0** (derived from Liquid AI's LFM2.5) | `resources/commentary/`                                    | LICENSE and NOTICE ship with them. Free for commercial use under 10 million USD annual revenue. **Not an OSI-approved license** (see SignPath below).            |
| elevate.exe, NSIS plugins, uninstaller                                                      | electron-builder 26 | MIT / zlib                                                  | installer, `resources/elevate.exe`                         | electron-builder's own.                                                                                                                                          |
| Fonts                                                                                       | none bundled        | n/a                                                         | n/a                                                        | The interface uses Windows' fonts (Segoe UI, Segoe UI Emoji); "Inter" is used only if the user has it installed.                                                 |
| Icons and logo                                                                              | GameMate's own      | GPL-3.0-or-later (with the app)                             | `build/icon.png`, `resources/icon.png`                     | `src/renderer/src/assets/electron.svg` and `wavy-lines.svg` are leftovers from electron-vite's template and unused.                                              |

## Downloaded when the user asks (not in the installer)

| Component                                          | License                | Notes                                                                                                                                           |
| -------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Qwen3.5 2B / 4B / 9B GGUF (Unsloth's quantization) | Apache-2.0             | Pinned revision, size and SHA-256 in code.                                                                                                      |
| LFM2.5 1.2B Instruct GGUF (Liquid AI)              | LFM Open License v1.0  | Pinned revision, size and SHA-256.                                                                                                              |
| PP-OCRv6 small (PaddlePaddle)                      | Apache-2.0             | Pinned revision, size and SHA-256.                                                                                                              |
| Whisper tiny / base / small (onnx-community)       | MIT (OpenAI's Whisper) | Pinned revision; checked against Hugging Face's listing for that revision (sizes and LFS SHA-256), not against hashes in GameMate's repository. |
| Kokoro-82M (onnx-community)                        | Apache-2.0             | As above.                                                                                                                                       |
| Supertonic 3 (Supertone)                           | BigScience OpenRAIL-M  | As above. Its use restrictions (paragraph 5) are passed on word for word in the Terms §8, as OpenRAIL-M requires.                               |

All of these are data files (weights, settings, vocabularies). GameMate never downloads programs.

## Flags

1. **In-app attribution.** Settings → Privacy & legal opens `resources/licenses`. THIRD-PARTY-NOTICES.md
   lists eSpeak NG, kokoro-js, Kokoro, llama.cpp and OpenMP, but not ONNX Runtime, Transformers.js,
   phonemizer, React and the other MIT/Apache packages in `app.asar`. Their licenses ask for the
   notice to travel with copies, so add them before release. (Not done here: it's a long,
   generated list and outside this branch's scope.)
2. **Supertonic (OpenRAIL-M)** may be redistributed, but every user must be bound by its use
   restrictions. GameMate does this in the Terms (§8), which users accept before downloading.
3. **LFM Open License** isn't OSI-approved (this only matters for SignPath, i.e. the EXE route). GameMate's own fine-tunings under it are bundled in the
   installer. SignPath Foundation asks that all components use OSI-approved licenses: tell
   SignPath about these files when applying, or ship them as a download instead.
4. Nothing found that can't be redistributed.

## GPLv3 and the Microsoft Store: the facts

- GameMate is licensed GPL-3.0-or-later (`LICENSE`, `package.json`). It also includes eSpeak NG,
  whose copyright belongs to its authors and which is GPL-3.0-or-later.
- `CONTRIBUTING.md` says contributions are licensed "the same way" (inbound = outbound). There is
  no contributor license agreement or copyright assignment.
- The git history (all branches) has commits by one person (TSCkey, the owner) and by
  dependabot[bot] (automated dependency version bumps). No other person has commits.
- The Store's distribution terms and the GPL's conditions on redistribution (for example, no
  further restrictions on recipients) have been discussed as possibly conflicting for apps that
  include other people's GPL code. eSpeak NG is such code.
- GameMate is distributed through the Store as an EXE that the Store downloads from GitHub. The
  same installer stays available on GitHub, with the source and the eSpeak NG source attached.

Whether any of this matters is a legal question. Get legal advice if in doubt, in particular
because GameMate ships eSpeak NG, a GPL component whose copyright holders are outside the project.
