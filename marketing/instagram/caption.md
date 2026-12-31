# Instagram captions

One bilingual caption that introduces Ghassla, for the narrated reel, in the voice of the LinkedIn post and the investor
deck. Post `marketing/promo-video/out/ghassla-narrated-vertical.mp4` (English) or `-ar.mp4` (Arabic) with its cover,
`out/ghassla-reel-cover.jpg` or `-ar.jpg`.

```text
Introducing Ghassla.
Laundry management, all in one place: the counter, the floor, the owner and the customer.
Designed for the laundry. Built for the Gulf. In Arabic and English.

نقدّم لكم غسلة.
إدارة المغسلة كلها في مكان واحد: الكاونتر، وداخل المغسلة، وصاحبها، والعميل.
صُمّمت للمغسلة، وبُنيت للخليج. بالعربية والإنجليزية.

Book a demo — link in bio.
احجز عرضًا تجريبيًا — الرابط في البايو.

#Ghassla #غسلة #Laundry #مغسلة #Bahrain #البحرين #SaudiArabia #السعودية #GCC #الخليج
```

## Carousel

The eight slides in `out/ghassla-carousel-01.jpg` … `-08.jpg` (1080 × 1350), rendered from the LinkedIn slides with
`TARGET=instagram node ../linkedin/render.mjs`: a swipe cue on the first slide, "Link in bio" on the last.

```text
Introducing Ghassla.
Laundry management, all in one place: the counter, the floor, the owner and the customer.
Swipe to see how it works.

نقدّم لكم غسلة.
إدارة المغسلة كلها في مكان واحد: الكاونتر، وداخل المغسلة، وصاحبها، والعميل.
اسحب لترى كيف تعمل.

Book a demo — link in bio.
احجز عرضًا تجريبيًا — الرابط في البايو.

#Ghassla #غسلة #Laundry #مغسلة #Bahrain #البحرين #SaudiArabia #السعودية #GCC #الخليج
```

## Carousel in Bahraini Arabic

The same eight slides in Bahraini dialect, right to left, with the product filmed in Arabic: `carousel-ar.html`, rendered by
`node render.mjs` to `out/ghassla-carousel-ar-01.jpg` … `-08.jpg` (1080 × 1350).

```text
شنو غسلة؟
نظام واحد حق مغسلتك: الكاونتر، والعمّال، والحسابات، والزباين، كله في مكان واحد.
اسحب وشوف شلون تشتغل.

تبي تشوفها على الطبيعة؟ احجز عرض من الرابط اللي في البايو.

#غسلة #مغسلة #مغاسل #البحرين #السعودية #الخليج #Ghassla
```
