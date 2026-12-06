# Ghassla promo video

A promo for Ghassla and the Ghassla app, in four edits: the narrated documentary (below, 64 s), the documentary cut (52 s, no narration), a fast cut, and the first narrated version, in English (67 s) and Arabic (87 s), in the style of a narrated "story edit":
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

## The narrated documentary

The documentary cut told by a narrator (`src/doc/Narrated.tsx`): 64 s in English and 70 s in Arabic, with the cuts and the
captions on his words, as in a story edit. It shares its shots, footage and look with the documentary cut below.

| Output | Size | For |
|---|---|---|
| `out/ghassla-narrated-vertical.mp4` · `-ar` | 1080×1920 | Reels, TikTok, Shorts, WhatsApp Status |

- **Narration:** ElevenLabs, model `eleven_v4`: "Michael – Deep, Documentary Narrator" in English and "Yousuf – Cinematic
  Emirati Narrator" in Arabic. The takes and their word timings are `assets/voice/doc-narration-{en,ar}.*`.
- **Timing:** `scripts/doc_cues.py` turns the word timings into `src/doc/cues-{en,ar}.json`. Each shot starts two frames
  before its cue word (the cue words are listed in `src/doc/cues.json` for both languages), and the captions are the
  narration a phrase at a time, revealed word by word as it is spoken. Words listed under `serif` in `cues.json` set
  their phrase in the serif italic.
- **Music:** "Masking the Masters" by Eugenio Mininni (Mixkit, Mixkit Stock Music Free License), started so that its lift
  lands on the cut to the logo ("This is Ghassla"), 5 LU under the voice in the pauses and ducked a further 6 dB while
  the narrator speaks.
- **Sound effects:** the same Epidemic Sound recordings, placed on the narration's cue words (`src/doc/narrated-sfx.json`),
  downloaded again for these videos into `public/doc/audio/sfx-narr-{en,ar}/`.

```bash
npm run narrated:cues             # after a new take: cue frames and captions from the word timings
npm run narrated:mix              # needs numpy, scipy, soundfile and pyloudnorm
npm run render:narrated           # the 4:3 film (video only), then the vertical with the mix
npm run render:narrated:ar
```

## The documentary cut

The main edit now: an editorial short film in the style of a story edit (`src/doc/Doc.tsx`). 74 shots in 52 seconds, told in
on-screen words over music and real sound, with no narration:

1. **A hundred years of laundries:** public-domain photographs from 1890 to 1958 (steam laundries, a 1918 counter stacked with
   parcels, a 1902 typing pool, switchboards, a 1958 delivery van), with film flicker, gate weave and dust.
2. **The problem:** the Gulf's cities at night, then paper tickets, lost shirts, ringing phones, debts in a notebook.
3. **The drop:** the Ghassla logo lands on the music's drop at 0:16.
4. **Four chapters** with serif titles, as in the reference: *#1 The counter* (the 1918 counter cuts to Ghassla's), *#2 The
   tag*, *#3 The message*, then a pause in the music before *#4 The money*.
5. **The Gulf:** Arabic and English, six currencies, one system, and the end card.

| Output | Size | For |
|---|---|---|
| `out/ghassla-doc-vertical.mp4` · `-ar` | 1080×1920 | Reels, TikTok, Shorts, WhatsApp Status: the film framed with a headline |
| `out/ghassla-doc-film.mp4` · `-ar` | 1440×1080 (4:3) | The film itself, the reference's aspect: YouTube, LinkedIn, the website |

Every cut sits on the music's 120 BPM grid (a beat is 15 frames): the music starts 16.02 s into the track so its drop lands
on frame 480, its pause on frame 915 and its biggest hit on frame 960.

### Sources and licences

The assets are listed in `src/doc/assets.json`, downloaded into `public/doc/` and never committed. They are licensed for use
in the video, not for redistribution.

- **Archive photographs:** Library of Congress, each marked "No known restrictions on publication" (National Photo Company,
  Detroit Publishing, Harris & Ewing, U.S. News & World Report and others). Photographs marked as possibly restricted were left out.
- **Stock footage:** Mixkit, under the Mixkit Stock Video Free License (commercial use, no attribution).
- **Music:** "Sparta" by Arulo, Mixkit, under the Mixkit Stock Music Free License.
- **Sound effects:** Epidemic Sound recordings through the Higgsfield connector (`search_sound_effects`, then
  `download_sound_effect`). Each download covers one track in one video, so every video, Arabic and English each, gets
  its own download into `public/doc/audio/sfx-<lang>/`. The ids are in `src/doc/assets.json`.

### Make it again

```bash
npm run doc:fetch                 # footage, photographs, music
# sound effects: download each id in src/doc/assets.json with the Higgsfield connector, once per video,
# into public/doc/audio/sfx-en/ and sfx-ar/ under the names used in src/doc/sfx.json
npm run doc:mix                   # needs numpy and soundfile: mixes and masters to -14 LUFS
npm run render:doc                # the 4:3 film, then the vertical version that frames it
npm run render:doc:ar
```

The cue sheet for the sound is `src/doc/sfx.json` (frame, sound, start in the file, length, gain). The shots, their words in
both languages and their treatment are the `SHOTS` list in `src/doc/Doc.tsx`.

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
