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

## Focus ring check

`npm run audit:focus` measures the keyboard focus ring in real pixels, in the dark and the light theme. It opens an offscreen window and reads the pixel column and row across the edge of four controls:

- the CLI button in the header;
- the "Desinstalar" button in the uninstaller;
- the field of the CLI modal;
- a button inside the console surface.

For each control it reports the indicator band, its width and its contrast against both neighbours, plus the hairline when one is visible. It writes `verification/focus-audit.json` and `verification/focus-audit-light.json`.

The command needs the dev server on `http://127.0.0.1:3000` (`npm run dev` in another terminal). It exits with code 1 when any point fails, when the server returns an empty software inventory, or when the run cannot start. It exits with 0 only when every measured point passes.

`npm run check:focus` runs the build first and then `npm run audit:focus`, so the CSS being measured is the CSS that ships. The dev server must be running before you call it.
