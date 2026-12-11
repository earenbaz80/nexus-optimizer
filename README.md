<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/61c6a2c5-84b6-4f33-93aa-d484546c0dfd

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Releases

A tag publishes a release. The Release workflow, on `windows-latest`, builds the app, checks that the tag matches the `package.json` version, uploads the installers and stops if the checksums are missing.

1. Raise the version and commit it:
   ```bash
   npm version 1.0.7 --no-git-tag-version
   git commit -m "Sube la version a 1.0.7 para el release del tag" package.json package-lock.json
   ```
2. Push the commit and the tag:
   ```bash
   git push origin main
   git tag v1.0.7
   git push origin v1.0.7
   ```

The release gets three files: `Nexus.Optimizer.1.0.7.exe` (portable), `Nexus.Optimizer.Setup.1.0.7.exe` (installer) and `SHA256SUMS.txt`. The workflow writes the release notes: a table with each file, its size and its SHA-256, the commits since the previous tag, and the steps to check the downloads. Names use dots, not spaces, so the table, the checksum lines and the downloaded files say the same thing.

The list copies each commit subject as written, with two rules:

- **The version commit does not appear.** A commit whose subject starts with `Sube la version a `, with or without the accent, only raises the version, so the notes leave it out. When it is the only commit since the previous tag, the list says `Solo el cambio de versión.`
- **An English subject shows in Spanish only if the table has it.** `.github/release-notes-es.json` maps a subject to its Spanish text. A subject that is not in the table stays in English, so a missing line is visible instead of passing as a translation. Add one entry per English subject, for example `"Add MIT License to the project": "Agrega la licencia MIT al proyecto"`.

`npm run check:releases` reads the published releases and stops with exit code 1 when one differs: the title `Nexus Optimizer X.Y.Z`, the four sections, one filled row per file in the order the workflow writes them (the two `.exe`, then `SHA256SUMS.txt`, then any other file), and no line that the version filter would drop. It also compares the size and the hash of each row with the file the release holds, so a body with an old hash does not pass. A file that publishes no digest gets a note and does not fail the release. It needs `gh` logged in, or a token in `GH_TOKEN` or `GITHUB_TOKEN`. `src/tests/releaseBodyCheck.test.ts` feeds that check made-up releases, so the rules stay tested without the network: the title, the two `.exe` first and then `SHA256SUMS.txt`, a repeated row, a release with no `SHA256SUMS.txt`, a row with an old size or hash, a draft, a release without notes, and a tag with a suffix or with build metadata such as `v1.2.0+meta`.

To check a download, put `SHA256SUMS.txt` next to the `.exe` you got and run one of these:

```powershell
get-filehash -Algorithm SHA256 '.\Nexus.Optimizer.Setup.1.0.7.exe'
```

```bash
sha256sum -c SHA256SUMS.txt
```

The value must equal the line with the same file name. `SHA256SUMS.txt` uses LF line endings, so `sha256sum -c` works on Linux and macOS without changing anything.

### An old release with no table or no checksums

Releases made before the workflow wrote the notes have only the changelog link, and some have no `SHA256SUMS.txt`. Fix them with the data GitHub already has, not with a copy made on your machine. These commands need the GitHub CLI installed and logged in once with `gh auth login`; without a token they stop with `authentication required`.

1. Read the size and hash of each file from the release:
   ```bash
   gh release view v1.0.4 --json body,assets \
     -q '.assets[] | "\(.name) \(.size) \(.digest)"'
   ```
   It prints one line per asset, for example `Nexus.Optimizer.1.0.4.exe 131721425 sha256:37b04b00…`. The `digest` is the SHA-256 GitHub computed when it received the upload, so it describes the bytes a user downloads. Keep the part after `sha256:`: the checksum file carries the bare hash.
2. Write the body with the same four sections as the current releases: `Archivos adjuntos`, `Cambios`, `Cómo verificar los checksums`, `Requisitos`. The table needs three filled cells on every row: name, size, hash. Set it with:
   ```bash
   gh release edit v1.0.4 --notes-file notes.md
   ```
   The tag position is the release to edit. Without `--title` the current title stays.
3. If the release has no `SHA256SUMS.txt`, write one line per published file (`<hash>  <name>`, two spaces, the bare hash, the name exactly as it appears in the release) with LF endings, and upload it:
   ```bash
   gh release upload v1.0.4 SHA256SUMS.txt --clobber
   ```
   `--clobber` deletes the old asset before it uploads the new one, so keep a copy of the file until the command ends with 0. Without the flag, an asset with the same name stops the upload.
4. Check the result from the release itself: download the files to an empty folder, run `sha256sum -c SHA256SUMS.txt`, and read the body back with `gh release view v1.0.4 --json body`. The public download URL can serve an older copy for a while; the asset the API returns is the current one.

## Continuous integration

`.github/workflows/ci.yml` runs on four triggers:

- **A push and a pull request.** The full check: typecheck, i18n keys, tests and build.
- **The Run workflow button in the Actions tab** (`workflow_dispatch`). The release check alone, for when a release body was edited by hand and you do not want to wait for the next push.
- **Once a day at 06:00 UTC** (`schedule`). The release check alone, so an edited body shows up without a push.
- **A tag**, which is also a push: the full check, plus the Release workflow.

The release check is `npm run check:releases`, described above. The button and the daily run skip the typecheck job, and the manual ones keep their own queue, so a push at 06:00 does not cancel the daily run.

## Focus ring check

`npm run audit:focus` measures the keyboard focus ring in real pixels, in the dark and the light theme. It opens an offscreen window and reads a line of pixels across all four edges of each control: top, left, right and bottom. The four controls are:

- the CLI button in the header;
- the "Desinstalar" button in the uninstaller;
- the field of the CLI modal;
- a button inside the console surface.

For each control it reports the indicator band on each edge, its width and its contrast against both neighbours, plus the hairline when one is visible. It writes `verification/focus-audit.json` and `verification/focus-audit-light.json`.

A point fails when any of the four edges has no ring band, or when the ring has less than 3:1 against a neighbour. A missing band means the ring is not painted on that side, usually because the container clipped it with `overflow`. A point also fails when the control that holds the focus is not the one the point selected, or is not the expected type: a modal that moves the focus must not change the measured control when the layout changes.

The window is 1400x900 by default. Add `--size=900x800` (or set `AUDIT_SIZE`) to measure a narrower layout. Add `--app` to measure inside the real Electron window instead: it runs `electron/main.js`, loads the built `dist/index.html` with the app preload and CSP, and reads pixels with `capturePage`. The app window appears on screen while it runs.

The command needs the dev server on `http://127.0.0.1:3000` (`npm run dev` in another terminal). It exits with code 1 when any point fails, when the server returns an empty software inventory, or when the run cannot start. It exits with 0 only when every measured point passes.

`npm run audit:focus:clip` is the test of that rule. It forces the light theme, moves the "Desinstalar" button 4 px inside a box with `overflow: hidden` that is 4 px larger than the button, so the ring fits on the top and left sides and is cut on the right and bottom. The test passes only when the point fails and `clipped` is exactly `["right","bottom"]`. It exits with code 0 when it sees that, and with 1 when it does not, so a test that sees nothing reads as a failure. Run it with the dev server up.

`npm run audit:focus:clip:right` cuts only the right side: the box keeps room at the top, left and bottom, and `clipped` must be exactly `["right"]`. It uses the same exit rule: 0 when it sees that, 1 when it does not.

`npm run audit:focus:clip:header` covers a ring that is drawn inside the box. A container cannot cut that ring, so the test adds `clip-path: inset(0 8px 0 0)` to the header button and expects `clipped` to be exactly `["right"]`.

`npm run check:focus` does the whole check in one command: it runs the build, starts the dev server on `127.0.0.1:3000`, runs the three clip tests, then the normal audit, and stops the server it started, once. The CSS being measured is the CSS that ships. If a server already listens on `:3000`, it uses that one and leaves it running. It exits with the code of the audit.
