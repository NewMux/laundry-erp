# Ghassla on LinkedIn: the introduction photos

Eight portrait photos (4:5, exported at 2160 × 2700) that introduce Ghassla, made from the product slides of the investor deck
and in its look: Inter Display headlines, the warm off-white, Ghassla blue and navy. The investor slides (market size,
revenue, pricing, distribution, the round) are left out. The post that goes with them is in `post.md`.

1. Laundry management, all in one place.
2. When the counter runs on paper.
3. Take orders. Print tags.
4. Know where every order is.
5. Ready. On their phone.
6. Close the day with the numbers.
7. Designed for the laundry. Built for the Gulf.
8. The product is built. The launch is next.

## Make them

```bash
python3 extract_deck.py path/to/Ghassla_Investor_Presentation.pdf   # the deck's mockups, into assets/deck/ (git-ignored)
node render.mjs                                                       # out/ghassla-intro-01.jpg … 08.jpg (git-ignored)
```

`extract_deck.py` needs poppler's `pdfimages` and Pillow; `render.mjs` needs Playwright (set `PLAYWRIGHT_PATH` to use a
global install) and the Inter and Inter Display fonts installed. The photos are the sections of `slides.html`, 1080 × 1350
each: edit the words and the layout there. The scanner phone and the printed tags come from the video's screenshots in
`../promo-video/public/shots/`, and the logos from `../promo-video/public/brand/`.
