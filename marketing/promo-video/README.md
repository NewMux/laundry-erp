# Ghassla promo video

A promo for Ghassla and the Ghassla app, in English (67 s) and Arabic (87 s), in the style of a narrated "story edit":
a black-and-white problem act, three numbered moves, the product doing each one, a logo reveal and a call to action.
Built in code with [Remotion](https://www.remotion.dev), from real footage of the product.

| Output | Size | For |
|---|---|---|
| `out/ghassla-promo-vertical.mp4` · `-ar` | 1080×1920 | Instagram Reels, TikTok, YouTube Shorts, WhatsApp Status |
| `out/ghassla-promo-wide.mp4` · `-ar` | 1920×1080 | YouTube, LinkedIn, the website, sales calls |
| `out/ghassla-fastcut.mp4` · `-ar` | 1080×1920 | The fast cut (23.5 s): no narration, no sound effects, no audio track |

The Arabic cut is the same film, made in Arabic rather than subtitled. It has its own narration, Arabic captions (Readex Pro, with the
emphasised words in Amiri), the web app and customer app filmed in Arabic (right to left, with Arabic receipts, tags, documents
and WhatsApp message), and Arabic handwriting (Aref Ruqaa) on the paper props.

## The fast cut

A second edit, `src/cut/Cut.tsx`: 42 shots in 23.5 seconds, carried by picture and on-screen words alone. It has no narration,
no sound effects and no audio track, so a track can be added on the platform (TikTok, Reels, Shorts) and the edit sits under it.
Every cut lands on a 120 BPM grid: a beat is 15 frames, and the quickest cuts are half-beats of 7 and 8 frames. The shots, their
words in both languages and their effects (flash, invert, glitch) are the `SHOTS` list at the top of the file; change a shot's `d`
to retime it. It reuses the narrated film's scenes and footage, so the Arabic cut gets the Arabic screens.

## What is in it

- **Narration:** ElevenLabs, model `eleven_v4`: "Michael – Deep Documentary Narrator" in English and "Celil – Arabic Narrator" (Modern Standard Arabic) in Arabic. The takes and their word timings are in `assets/voice/`.
- **Script:** `assets/voice/narration-{en,ar}.words.json`, one entry per spoken word. Captions, cuts and sound effects follow these timings through named sync points (`marks` in `assets/spec.json` and `assets/spec-ar.json`), so the scenes work for either language.
- **Footage:** real screens of the web app and the customer app, filmed with Playwright (`scripts/capture-*.mjs`) against a filming database (`scripts/seed-video-shop.ts`: the demo shop renamed "Pearl Fresh Laundry", with six weeks of orders). No stock footage and no generated images.
- **Music and sound effects:** composed and synthesised in `scripts/build_audio.py`, with no samples and nothing licensed. The mix is mastered to −14 LUFS and −1 dBTP, the level social platforms normalise to.
- **Fonts:** Readex Pro (the brand typeface, Latin and Arabic), Instrument Serif (the italic display lines) and Caveat (the handwriting). All are under the SIL Open Font License.

## Render

```bash
npm install
npm run render:vertical      # English
npm run render:wide
npm run render:vertical:ar   # Arabic
npm run render:wide:ar
npm run render:cut           # the fast cut, English
npm run render:cut:ar        # the fast cut, Arabic
```

Preview and scrub in the studio with `npm run studio`.

Remotion writes full-range video (`yuvj420p`), which some players and platforms show with crushed blacks. Before delivery,
re-encode to standard range; the same command at 720×1280 and `-crf 22` makes the small copy for WhatsApp (about 5 MB for the
fast cut). Drop `-an` for the narrated films, which have sound.

```bash
ffmpeg -i out/ghassla-fastcut-ar.mp4 -vf "scale=1080:1920:in_range=pc:out_range=tv:flags=lanczos,format=yuv420p" \
  -c:v libx264 -profile:v high -preset slow -crf 16 -color_range tv -colorspace bt470bg -movflags +faststart -an out/final.mp4
```

## Change it

- **Timing, cuts and captions:** edit `assets/spec.json` (or `spec-ar.json`), then run `python3 scripts/build_audio.py` (or `… ar`; it needs numpy, scipy, soundfile and pyloudnorm). That rebuilds `public/audio/mix.wav` and `src/timeline.json` (or `mix-ar.wav` and `timeline-ar.json`). Scenes start on the word given in `scenes[].at`; caption pages and their emphasis words are in `captions`; `marks` name the words that effects and animations land on.
- **On-screen words:** `src/i18n.ts` (tickets, notebook, phone call, stamps, currencies, end card) in both languages.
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
# Arabic: the web app in Arabic (switches the shop's documents to Arabic for the shoot, then back), and the app's live tracking
node scripts/capture-ar.mjs && APP_LANG=ar LANG_DIR=ar node scripts/capture-app-live.mjs
```

Arabic stills go to `public/shots/ar/` under the English names; `src/shots-ar.json` lists them, and anything missing falls back to the English still.

The capture scripts save PNGs. Convert them to JPEG (quality 90) under the same names before rendering.
