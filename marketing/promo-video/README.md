# Ghassla promo video

A 67-second promo for Ghassla and the Ghassla app, in the style of a narrated "story edit":
a black-and-white problem act, three numbered moves, the product doing each one, a logo reveal and a call to action.
Built in code with [Remotion](https://www.remotion.dev), from real footage of the product.

| Output | Size | For |
|---|---|---|
| `out/ghassla-promo-vertical.mp4` | 1080×1920 | Instagram Reels, TikTok, YouTube Shorts, WhatsApp Status |
| `out/ghassla-promo-wide.mp4` | 1920×1080 | YouTube, LinkedIn, the website, sales calls |

## What is in it

- **Narration:** ElevenLabs, voice "Michael – Deep Documentary Narrator", model `eleven_v4`. The take and its word timings are in `assets/voice/`.
- **Script:** `assets/voice/narration-en.words.json`, one entry per spoken word. The captions, cuts and sound effects all follow these timings.
- **Footage:** real screens of the web app and the customer app, filmed with Playwright (`scripts/capture-*.mjs`) against a filming database (`scripts/seed-video-shop.ts`: the demo shop renamed "Pearl Fresh Laundry", with six weeks of orders). No stock footage and no generated images.
- **Music and sound effects:** composed and synthesised in `scripts/build_audio.py`, with no samples and nothing licensed. The mix is mastered to −14 LUFS and −1 dBTP, the level social platforms normalise to.
- **Fonts:** Readex Pro (the brand typeface, Latin and Arabic), Instrument Serif (the italic display lines) and Caveat (the handwriting). All are under the SIL Open Font License.

## Render

```bash
npm install
npm run render:vertical
npm run render:wide
```

Preview and scrub in the studio with `npm run studio`.

## Change it

- **Timing, cuts and captions:** edit `assets/spec.json`, then run `python3 scripts/build_audio.py` (it needs numpy, scipy, soundfile and pyloudnorm). That rebuilds `public/audio/mix.wav` and `src/timeline.json`. Scenes start on the word given in `scenes[].at`; caption pages and their serif emphasis words are in `captions`.
- **Scenes:** `src/scenes/` holds the problem act (`Problem.tsx`), the moves and title cards (`Moves.tsx`), the product (`Product.tsx`) and the logo and end card (`Brand.tsx`).
- **Call to action:** the end card shows "Book a demo", "Link in bio" and ghassla.com (`Cta` in `Brand.tsx`).
- **New narration:** generate a new take, save it as `assets/voice/narration-en.mp3` with its word timings, then run `build_audio.py`.

## Re-film the product

Start the API and the web app against a filming database, then run the capture scripts (they use the repository's Playwright; set `PLAYWRIGHT_PATH` to use another install). Never point them at a real shop's database: the seed writes demo customers and orders.

```bash
cd apps/api && DATABASE_URL=postgresql://…/laundry_video npx tsx ../../marketing/promo-video/scripts/seed-video-shop.ts
node scripts/capture-saas.mjs && node scripts/capture-extras.mjs && node scripts/capture-phone.mjs
APP_DIR=../laundry-customer-app node scripts/capture-app.mjs && node scripts/capture-app-live.mjs
node scripts/measure.mjs
```

The capture scripts save PNGs. Convert them to JPEG (quality 90) under the same names before rendering.
