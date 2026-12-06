import { Audio } from '@remotion/media';
import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo, Sequence, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Grain, type Rect, mirrorRect } from '../components/kit';
import { asScene } from '../cut/Cut';
import { STR } from '../i18n';
import { Symbol } from '../scenes/Brand';
import { Chat, Packages, Statement } from '../scenes/Product';
import { BACK, C, CLAMP, DISPLAY_AR, OUT, SANS, SERIF, tween } from '../theme';
import { type Lang, SceneContext, TIMELINES, TimelineContext, useScene } from '../timeline';

/**
 * The documentary cut: an editorial short film in the style of a story edit. Archive photographs of laundries from
 * 1890 to 1958, stock footage of the Gulf today, and the product itself, cut on the beat of the music, with the story
 * told in on-screen words. Drawn at 4:3 (1440×1080); the vertical version frames this film.
 *
 * Beat grid: the music runs at 120 BPM from 16.02 s into the track, so a beat is 15 frames and every cut below lands
 * on one. The drop lands on frame 480, the music stops for a breath around frame 915, and the biggest hit is frame 960.
 */
const FPS = 30;
export type T2 = { en: string; ar: string };
export const t = (en: string, ar: string): T2 => ({ en, ar });

type Grade = 'bw' | 'doc' | 'night' | 'tech' | 'warm' | 'none';
const GRADE: Record<Grade, string> = {
  bw: 'grayscale(1) contrast(1.3) brightness(0.95)',
  doc: 'saturate(0.62) contrast(1.12) sepia(0.1) brightness(0.96)',
  night: 'saturate(0.9) contrast(1.16) brightness(0.95)',
  tech: 'saturate(0.78) contrast(1.16) hue-rotate(-6deg) brightness(0.96)',
  warm: 'sepia(0.32) saturate(0.8) contrast(1.12)',
  none: '',
};

const DESK = { w: 2880, h: 1800 };
/** A 4:3 window `w` wide into a still, from (x, y). */
export const r43 = (x: number, y: number, w: number): Rect => ({ x, y, w, h: Math.round((w * 3) / 4) });

export type V =
  | { k: 'clip'; id: string; at: number; grade?: Grade; zoom?: [number, number]; fx?: number; fy?: number }
  | { k: 'photo'; id: string; w: number; h: number; rect?: Rect; zoom?: [number, number]; fx?: number; fy?: number; grade?: Grade }
  | { k: 'ui'; src: string; w: number; h: number; from: Rect; to?: Rect; mirror?: boolean; raw?: boolean }
  | { k: 'phone'; src: string; raw?: boolean; bg?: string; tilt?: number }
  | { k: 'strip'; src: string; w: number; h: number }
  | { k: 'scene'; id: 'chat' | 'packages' | 'statement'; seek?: number; span?: number; marks?: Record<string, number> }
  | { k: 'stamp'; src: string; from: Rect }
  | { k: 'black' }
  | { k: 'logo' }
  | { k: 'currency'; i: number }
  | { k: 'collage' }
  | { k: 'cta' };

export type Shot = {
  d: number;
  v: V;
  text?: T2;
  serif?: boolean;
  /** A chapter title over the picture: "#1 The counter". */
  chapter?: { n: string; title: T2 };
  /** Show the chapter title for this many frames, then fade it and lift the dim (default: the whole shot). */
  chapterFor?: number;
  /** Archive look: flicker, gate weave, dust. */
  archive?: boolean;
  fx?: ('flash' | 'glitch' | 'invert')[];
  /** Darken the picture under the words. */
  dim?: number;
  /** Frames into the shot before the words appear. */
  wait?: number;
  /** On light pictures: dark words, or white words on a black plate. */
  ink?: 'dark' | 'plate';
  /** Where the words sit: the middle (default), beside a phone, or low. */
  at?: 'side' | 'bottom';
};

export const photo = (id: string, w: number, h: number, extra: Partial<Extract<V, { k: 'photo' }>> = {}): V => ({ k: 'photo', id, w, h, ...extra });
export const clip = (id: string, at: number, extra: Partial<Extract<V, { k: 'clip' }>> = {}): V => ({ k: 'clip', id, at, ...extra });
export const ui = (src: string, from: Rect, to?: Rect, extra: Partial<Extract<V, { k: 'ui' }>> = {}): V => ({ k: 'ui', src, ...DESK, from, to, mirror: true, ...extra });

export const SHOTS: Shot[] = [
  // ── A hundred years of laundries ──
  { d: 15, v: clip('4421', 5.2, { grade: 'warm' }), archive: true },
  { d: 30, v: photo('935532', 1024, 770, { zoom: [1.14, 1.04] }), text: t('For a hundred years,', 'لأكثر من مئة عام،'), archive: true, fx: ['flash'] },
  { d: 15, v: photo('c44377', 1024, 830, { zoom: [1.12, 1.06] }), text: t('laundries', 'كانت المغاسل'), archive: true },
  { d: 15, v: photo('ce7bcf', 640, 508, { zoom: [1.12, 1.05] }), text: t('ran on', 'تعمل على'), archive: true },
  { d: 15, v: photo('9ca433', 1024, 810, { zoom: [1.1, 1.04] }), text: t('paper,', 'الورق،'), archive: true },
  { d: 15, v: photo('c6d021', 1024, 827, { zoom: [1.12, 1.05] }), text: t('memory,', 'الذاكرة،'), archive: true },
  { d: 30, v: photo('721590', 1024, 690, { zoom: [1.04, 1.14], fx: 0.6 }), text: t('and trust.', 'والثقة.'), serif: true, archive: true },
  { d: 30, v: photo('722b7a', 1024, 824, { zoom: [1.1, 1.02] }), text: t('It worked.', 'ونجح ذلك.'), archive: true },
  { d: 15, v: clip('50998', 1.5, { grade: 'night' }), text: t('Until', 'حتى'), fx: ['flash'] },
  { d: 15, v: clip('20211', 0.8, { grade: 'night' }), text: t('the cities', 'كبرت') },
  { d: 30, v: clip('28605', 0.5, { grade: 'night', zoom: [1, 1.1] }), text: t('grew.', 'المدن.'), serif: true },
  // ── The problem ──
  { d: 30, v: clip('22179', 2, { grade: 'doc', zoom: [1.05, 1.15] }), text: t('Hundreds of orders a day.', 'مئات الطلبات يومياً.') },
  { d: 15, v: clip('21333', 3, { grade: 'bw' }), text: t('Paper tickets.', 'تذاكر ورقية.') },
  { d: 15, v: clip('23327', 2, { grade: 'doc' }), text: t('Lost shirts.', 'قمصان ضائعة.') },
  { d: 15, v: clip('20241', 6, { grade: 'doc' }), text: t('Mixed orders.', 'طلبات مختلطة.') },
  { d: 15, v: clip('100880', 3, { grade: 'warm' }), text: t('Phones', 'هواتف') },
  { d: 15, v: photo('d51f0e', 1024, 820, { zoom: [1.15, 1.05] }), text: t('ringing.', 'لا تتوقف.'), archive: true },
  { d: 30, v: clip('100853', 3, { grade: 'doc' }), text: t('“Is my order ready?”', 'هل طلبي جاهز؟'), serif: true },
  { d: 15, v: clip('22855', 4, { grade: 'doc' }), text: t('Debts', 'ديون') },
  { d: 15, v: clip('25595', 9.5, { grade: 'doc' }), text: t('in a notebook.', 'في دفتر.') },
  { d: 15, v: clip('100879', 2, { grade: 'warm' }), text: t('Cash', 'وصندوق') },
  { d: 15, v: clip('46980', 4, { grade: 'doc' }), text: t('that never adds up.', 'لا يتطابق أبداً.') },
  { d: 30, v: clip('16139', 3, { grade: 'doc', zoom: [1.02, 1.1] }), text: t('Every night,', 'وكل ليلة،') },
  { d: 15, v: clip('4135', 5, { grade: 'bw' }), text: t('the same question:', 'السؤال نفسه:'), fx: ['glitch'] },
  { d: 15, v: { k: 'black' }, text: t('where did it all go?', 'أين ذهب كل شيء؟'), serif: true },
  // ── The drop: Ghassla ──
  { d: 45, v: { k: 'logo' }, fx: ['flash', 'glitch'] },
  { d: 15, v: clip('23282', 3, { grade: 'tech' }), text: t('Laundry,', 'مغسلتك،') },
  { d: 15, v: clip('47792', 4, { grade: 'tech' }), text: t('run like', 'تُدار') },
  { d: 15, v: clip('28676', 6, { grade: 'tech' }), text: t('a system.', 'كنظام.'), serif: true },
  // ── #1 The counter ──
  { d: 15, v: photo('bb0752', 1024, 827, { zoom: [1.1, 1.04], grade: 'bw' }), chapter: { n: '#1', title: t('The counter', 'الكاونتر') }, archive: true, dim: 0.55, fx: ['flash'] },
  { d: 8, v: ui('p-03-pick1.jpg', r43(380, 150, 1600), r43(420, 190, 1500)), text: t('Tap.', 'اضغط.'), ink: 'plate' },
  { d: 7, v: ui('p-05-pick3.jpg', r43(420, 190, 1500), r43(450, 220, 1420)), text: t('Tap.', 'اضغط.'), ink: 'plate' },
  { d: 8, v: ui('p-07-pick5.jpg', r43(450, 220, 1420), r43(480, 240, 1340)), text: t('Tap.', 'اضغط.'), ink: 'plate' },
  { d: 7, v: ui('p-08-pick6.jpg', r43(480, 240, 1340), r43(500, 260, 1280)), text: t('Tap.', 'اضغط.'), ink: 'plate' },
  { d: 15, v: ui('p-09-pick7.jpg', r43(1500, 40, 1380), r43(1560, 60, 1300)), text: t('7 pieces.', '7 قطع.'), fx: ['flash'], ink: 'plate', at: 'bottom' },
  { d: 30, v: { k: 'strip', src: 'print-tags.jpg', w: 1208, h: 4232 }, text: t('7 barcodes.', '7 ملصقات باركود.'), ink: 'plate', at: 'bottom' },
  // ── #2 The tag ──
  { d: 15, v: clip('14967', 0.6, { grade: 'doc', zoom: [1.15, 1.08], fy: 0.4 }), chapter: { n: '#2', title: t('The tag', 'الملصق') }, dim: 0.5 },
  { d: 8, v: { k: 'phone', src: 'm-scan-1.jpg', bg: C.navy, tilt: -4 }, text: t('Scan.', 'امسح.') },
  { d: 7, v: { k: 'phone', src: 'm-scan-2.jpg', bg: '#E9A23B', tilt: 3 }, text: t('Scan.', 'امسح.') },
  { d: 15, v: { k: 'phone', src: 'm-scan-3.jpg', bg: C.green, tilt: -2 }, text: t('Ready.', 'جاهز.'), serif: true, fx: ['flash'] },
  { d: 45, v: ui('d-board.jpg', r43(380, 330, 1300), r43(1560, 330, 1300)), text: t('Nothing gets lost.', 'لا شيء يضيع.'), ink: 'plate' },
  // ── #3 The message ──
  { d: 15, v: clip('39780', 6, { grade: 'doc' }), chapter: { n: '#3', title: t('The message', 'الرسالة') }, dim: 0.5 },
  { d: 30, v: { k: 'scene', id: 'chat', marks: { chatIn: 2, chatHlFrom: 12, chatHlTo: 20 } }, text: t('“Your order is ready.”', 'طلبك جاهز.'), serif: true, wait: 6, at: 'side' },
  { d: 15, v: clip('51123', 2, { grade: 'doc' }), text: t('No calls.', 'بلا مكالمات.') },
  { d: 15, v: { k: 'phone', src: 'app-live-02-placed.jpg', bg: '#EDEAE3', tilt: 3 }, text: t('Pickup booked.', 'تم حجز الاستلام.'), ink: 'dark', at: 'side' },
  { d: 15, v: clip('42039', 4, { grade: 'night' }), text: t('Driver', 'السائق') },
  { d: 15, v: { k: 'phone', src: 'app-live-03-track-04.jpg', bg: '#EDEAE3', tilt: -3 }, text: t('on the way.', 'في الطريق.'), ink: 'dark', at: 'side' },
  { d: 30, v: clip('13253', 4, { grade: 'night' }), text: t('Live tracking.', 'تتبّع مباشر.') },
  { d: 30, v: clip('247', 8, { grade: 'doc', zoom: [1.05, 1.12] }), text: t('Nobody has to ask.', 'لا أحد يحتاج أن يسأل.') },
  // ── The breath ──
  { d: 45, v: { k: 'black' }, text: t('And the money?', 'والمال؟'), serif: true, wait: 10 },
  // ── #4 The money ──
  { d: 30, v: clip('2861', 2, { grade: 'warm', zoom: [1.1, 1.0] }), chapter: { n: '#4', title: t('The money', 'المال') }, dim: 0.55, fx: ['flash'] },
  { d: 15, v: { k: 'phone', src: 'app-en-05-wallet.jpg', bg: C.navy, tilt: -3 }, text: t('Prepaid.', 'رصيد مسبق.'), at: 'side' },
  { d: 15, v: { k: 'scene', id: 'packages', span: 24 }, text: t('Packages.', 'باقات.'), at: 'bottom' },
  { d: 15, v: { k: 'scene', id: 'statement', seek: 8, span: 30 }, text: t('Statements.', 'كشوف حساب.'), ink: 'plate', at: 'bottom' },
  { d: 15, v: ui('d-report-vat.jpg', r43(700, 280, 1760), r43(1000, 360, 1300)), text: t('VAT.', 'الضريبة.'), ink: 'dark', at: 'bottom' },
  { d: 30, v: { k: 'stamp', src: 'd-cash-counted.jpg', from: r43(560, 140, 1800) }, text: t('Closed every night.', 'إقفال كل ليلة.'), ink: 'plate', at: 'bottom' },
  { d: 15, v: clip('47014', 1, { grade: 'doc' }), text: t('Every fils', 'كل فلس') },
  { d: 30, v: ui('d-dashboard.jpg', r43(380, 520, 1500), r43(470, 700, 1000)), text: t('accounted for.', 'محسوب.'), serif: true, ink: 'dark', at: 'bottom' },
  // ── The Gulf ──
  { d: 15, v: ui('a-pos.jpg', r43(0, 0, 2400), r43(80, 60, 2200), { mirror: false, raw: true }), text: t('Arabic.', 'عربي.'), fx: ['flash'], ink: 'plate' },
  { d: 15, v: ui('p-09-pick7.jpg', r43(480, 0, 2400), r43(560, 60, 2200), { mirror: false, raw: true }), text: t('English.', 'إنجليزي.'), ink: 'plate' },
  ...[0, 1, 2, 3, 4, 5].map((i): Shot => ({ d: i % 2 ? 7 : 8, v: { k: 'currency', i } })),
  { d: 30, v: { k: 'collage' }, text: t('One system.', 'نظام واحد.'), serif: true, wait: 10 },
  { d: 30, v: clip('30971', 2, { grade: 'night', zoom: [1, 1.08] }), text: t('For the whole Gulf.', 'لكل الخليج.') },
  // ── The close ──
  { d: 30, v: photo('af5a35', 1024, 827, { zoom: [1.12, 1.04] }), text: t('The best laundries', 'أفضل المغاسل'), archive: true, fx: ['flash'] },
  { d: 30, v: photo('9ca433', 1024, 810, { zoom: [1.04, 1.12] }), text: t('don’t run on paper anymore.', 'لم تعد تعمل بالورق.'), archive: true, dim: 0.7 },
  { d: 15, v: clip('4135', 8, { grade: 'bw' }), fx: ['glitch'] },
  { d: 30, v: clip('47111', 6, { grade: 'doc', zoom: [1.05, 1.15] }), text: t('They run on', 'بل تعمل على') },
  { d: 60, v: { k: 'logo' }, fx: ['flash', 'glitch'] },
  // ── The end card ──
  { d: 135, v: { k: 'cta' } },
];

export const DOC_FRAMES = SHOTS.reduce((n, s) => n + s.d, 0);
export const DOC_STARTS = SHOTS.reduce<number[]>((a, s, i) => [...a, i === 0 ? 0 : a[i - 1] + SHOTS[i - 1].d], []);

const CURRENCIES = [
  ['BHD', 'د.ب', 0],
  ['SAR', 'ر.س', 1],
  ['AED', 'د.إ', 2],
  ['KWD', 'د.ك', 3],
  ['QAR', 'ر.ق', 4],
  ['OMR', 'ر.ع', 5],
] as const;

/** Fill the frame with `r` (image px) of an image or video, keeping its aspect. */
function cover(r: Rect, width: number, height: number) {
  const s = Math.max(width / r.w, height / r.h);
  return { s, left: width / 2 - (r.x + r.w / 2) * s, top: height / 2 - (r.y + r.h / 2) * s };
}
const lerpRect = (a: Rect, b: Rect, p: number): Rect => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p });

const ClipView: React.FC<{ v: Extract<V, { k: 'clip' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const z = v.zoom ? interpolate(frame, [0, d], v.zoom, CLAMP) : 1;
  const ox = (v.fx ?? 0.5) * 100;
  const oy = (v.fy ?? 0.5) * 100;
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <AbsoluteFill style={{ scale: z, transformOrigin: `${ox}% ${oy}%`, filter: GRADE[v.grade ?? 'doc'] || undefined }}>
        <OffthreadVideo
          src={staticFile(`doc/clips/${v.id}.mp4`)}
          trimBefore={Math.round(v.at * FPS)}
          muted
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${ox}% ${oy}%` }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const PhotoView: React.FC<{ v: Extract<V, { k: 'photo' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const r = v.rect ?? { x: 0, y: 0, w: v.w, h: v.h };
  const c = cover(r, width, height);
  const [z0, z1] = v.zoom ?? [1.08, 1.0];
  const z = interpolate(frame, [0, d], [z0, z1], CLAMP);
  return (
    <AbsoluteFill style={{ background: '#0b0b0b', overflow: 'hidden' }}>
      <AbsoluteFill style={{ scale: z, transformOrigin: `${(v.fx ?? 0.5) * 100}% ${(v.fy ?? 0.5) * 100}%`, filter: GRADE[v.grade ?? 'bw'] }}>
        <Img src={staticFile(`doc/archive/${v.id}.jpg`)} style={{ position: 'absolute', left: c.left, top: c.top, width: v.w * c.s, height: v.h * c.s }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const UIView: React.FC<{ v: Extract<V, { k: 'ui' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const { ar, shot } = useScene();
  const flip = ar && v.mirror;
  const from = flip ? mirrorRect(v.from, v.w) : v.from;
  const to = v.to ? (flip ? mirrorRect(v.to, v.w) : v.to) : from;
  const r = lerpRect(from, to, tween(frame, 0, d, 0, 1, (x) => x));
  const c = cover(r, width, height);
  return (
    <AbsoluteFill style={{ background: '#fff', overflow: 'hidden' }}>
      <Img src={shot(v.src, v.raw)} style={{ position: 'absolute', left: c.left, top: c.top, width: v.w * c.s, height: v.h * c.s }} />
    </AbsoluteFill>
  );
};

/** A phone screenshot as a floating card on a flat colour, the way the reference shows a profile page. */
const PhoneView: React.FC<{ v: Extract<V, { k: 'phone' }> }> = ({ v }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { shot } = useScene();
  const k = spring({ frame, fps, config: { damping: 15, stiffness: 190, mass: 0.7 } });
  const h = height * 0.98;
  const w = h * (1179 / 2556);
  return (
    <AbsoluteFill style={{ background: v.bg ?? C.navy, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 40%, rgba(255,255,255,0.18), rgba(0,0,0,0.35) 80%)' }} />
      <div
        style={{
          position: 'absolute',
          left: width / 2 - w / 2,
          top: height * 0.12,
          width: w,
          height: h,
          borderRadius: w * 0.09,
          overflow: 'hidden',
          rotate: `${(v.tilt ?? 0) * k}deg`,
          translate: `0px ${(1 - k) * 160}px`,
          boxShadow: '0 40px 90px rgba(0,0,0,0.45), 0 0 0 10px #0d0d0f',
        }}
      >
        <Img src={shot(v.src, v.raw)} style={{ width: '100%' }} />
      </div>
    </AbsoluteFill>
  );
};

const StripView: React.FC<{ v: Extract<V, { k: 'strip' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const { shot } = useScene();
  const w = width * 0.44;
  const s = w / v.w;
  const total = v.h * s;
  const y = interpolate(frame, [0, d], [height * 0.06, -(total - height * 0.94)], CLAMP);
  return (
    <AbsoluteFill style={{ background: '#151515' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, #2a2a2a, #0c0c0c 75%)' }} />
      <Img src={shot(v.src)} style={{ position: 'absolute', left: (width - w) / 2, top: y, width: w, height: total, boxShadow: '0 30px 80px rgba(0,0,0,0.6)' }} />
    </AbsoluteFill>
  );
};

const StampView: React.FC<{ v: Extract<V, { k: 'stamp' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { ar, tl } = useScene();
  const at = 6;
  const k = spring({ frame: frame - at, fps, config: { damping: 11, stiffness: 220, mass: 0.6 } });
  return (
    <AbsoluteFill>
      <UIView v={{ k: 'ui', src: v.src, ...DESK, from: v.from, to: { ...v.from, x: v.from.x + 40, y: v.from.y + 40, w: v.from.w * 0.9, h: v.from.h * 0.9 }, mirror: true }} d={d} />
      {frame >= at ? (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              rotate: '-8deg',
              scale: interpolate(k, [0, 1], [2.4, 1]),
              opacity: Math.min(1, k * 2),
              padding: '18px 44px',
              border: `11px solid ${C.green}`,
              borderRadius: 22,
              color: C.green,
              background: 'rgba(255,255,255,0.92)',
              fontFamily: SANS,
              fontWeight: 700,
              fontSize: ar ? 78 : 92,
              letterSpacing: ar ? 0 : '0.05em',
              direction: ar ? 'rtl' : 'ltr',
              whiteSpace: 'nowrap',
              boxShadow: '0 16px 50px rgba(0,0,0,0.35)',
            }}
          >
            {STR[tl.lang].stamp}
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

/** Ghassla: the symbol builds, the wordmark lands, an RGB split on the hit. */
const LogoView: React.FC<{ d: number }> = ({ d }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const size = 300;
  const word = spring({ frame: frame - 10, fps, config: { damping: 16, stiffness: 150 } });
  const ww = 560;
  const push = interpolate(frame, [0, d], [1, 1.07], CLAMP);
  const split = frame < 6 ? (6 - frame) * 4 : 0;
  const glow = 0.5 + 0.2 * Math.sin(frame / 5);
  const body = (dx: number, tint?: string) => (
    <AbsoluteFill style={{ translate: `${dx}px 0px`, mixBlendMode: tint ? 'screen' : undefined, opacity: tint ? 0.85 : 1, filter: tint ? `drop-shadow(0 0 0 ${tint})` : undefined }}>
      <div style={{ position: 'absolute', left: width / 2 - (size * 608) / 744 / 2, top: height * 0.17 }}>
        <Symbol size={size} t={frame + 4} />
      </div>
      <div style={{ position: 'absolute', left: (width - ww) / 2, top: height * 0.17 + size + 50, width: ww, opacity: word, translate: `0px ${(1 - word) * 40}px` }}>
        <Img src={staticFile('brand/wordmark-dark.png')} style={{ width: '100%' }} />
      </div>
    </AbsoluteFill>
  );
  return (
    <AbsoluteFill style={{ background: '#030507' }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 42%, rgba(47,128,255,${glow}) 0%, rgba(0,0,0,0) 46%)` }} />
      <AbsoluteFill style={{ scale: push }}>
        {split ? (
          <>
            <AbsoluteFill style={{ translate: `${-split}px 0px`, opacity: 0.6, filter: 'sepia(1) saturate(6) hue-rotate(-50deg)' }}>{body(0)}</AbsoluteFill>
            <AbsoluteFill style={{ translate: `${split}px 0px`, opacity: 0.6, filter: 'sepia(1) saturate(6) hue-rotate(160deg)' }}>{body(0)}</AbsoluteFill>
          </>
        ) : null}
        {body(0)}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const CurrencyView: React.FC<{ i: number }> = ({ i }) => {
  const frame = useCurrentFrame();
  const { tl } = useScene();
  const [code, sym, k] = CURRENCIES[i];
  const light = i % 2 === 1;
  const p = tween(frame, 0, 4, 0, 1, OUT);
  return (
    <AbsoluteFill style={{ background: light ? '#F2EFE8' : '#060606', alignItems: 'center', justifyContent: 'center', color: light ? '#0b0b0b' : '#fff' }}>
      <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 60, opacity: 0.7, marginBottom: -10 }}>{`0${i + 1} / 06`}</div>
      <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 290, letterSpacing: '-0.03em', lineHeight: 1, scale: interpolate(p, [0, 1], [1.2, 1]) }}>{code}</div>
      <div style={{ display: 'flex', gap: 26, alignItems: 'baseline', marginTop: 18, fontFamily: SANS, fontSize: 58 }}>
        <span style={{ color: C.blue, direction: 'rtl', fontWeight: 600 }}>{sym}</span>
        <span style={{ opacity: 0.8 }}>{STR[tl.lang].countries[k]}</span>
      </div>
    </AbsoluteFill>
  );
};

const COLLAGE: { src: string; w: number; h: number; r: Rect; raw?: boolean }[] = [
  { src: 'p-09-pick7.jpg', ...DESK, r: r43(380, 120, 2400) },
  { src: 'd-board.jpg', ...DESK, r: r43(380, 330, 1700) },
  { src: 'app-live-03-track-04.jpg', w: 1179, h: 2556, r: r43(0, 160, 1179) },
  { src: 'd-dashboard.jpg', ...DESK, r: r43(1100, 600, 1700) },
  { src: 'd-report-vat.jpg', ...DESK, r: r43(1080, 480, 1640) },
  { src: 'app-en-05-wallet.jpg', w: 1179, h: 2556, r: r43(0, 120, 1179) },
];

const CollageView: React.FC = () => {
  const frame = useCurrentFrame();
  const dim = tween(frame, 8, 14, 1, 0.45);
  const { fps, width, height } = useVideoConfig();
  const { ar, shot } = useScene();
  const gap = 14;
  const cw = (width - gap * 4) / 3;
  const ch = (height - gap * 3) / 2;
  return (
    <AbsoluteFill style={{ background: '#050505', filter: `brightness(${dim})` }}>
      {COLLAGE.map((c, i) => {
        const k = spring({ frame: frame - i * 2, fps, config: { damping: 14, stiffness: 200, mass: 0.6 } });
        const col = i % 3;
        const row = Math.floor(i / 3);
        const r = ar && c.w === 2880 ? mirrorRect(c.r, c.w) : c.r;
        const s = Math.max(cw / r.w, ch / r.h);
        return (
          <div
            key={c.src}
            style={{
              position: 'absolute',
              left: gap + col * (cw + gap),
              top: gap + row * (ch + gap),
              width: cw,
              height: ch,
              overflow: 'hidden',
              background: '#fff',
              opacity: k,
              scale: interpolate(k, [0, 1], [0.86, 1]),
            }}
          >
            <Img src={shot(c.src, c.raw)} style={{ position: 'absolute', left: cw / 2 - (r.x + r.w / 2) * s, top: ch / 2 - (r.y + r.h / 2) * s, width: c.w * s, height: c.h * s }} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const CtaView: React.FC<{ d: number }> = ({ d }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { tl, ar } = useScene();
  const T = STR[tl.lang];
  const head = spring({ frame: frame - 8, fps, config: { damping: 15, stiffness: 140 } });
  const pill = spring({ frame: frame - 20, fps, config: { damping: 12, stiffness: 160 } });
  const url = tween(frame, 30, 42, 0, 1);
  const fade = tween(frame, d - 24, d, 1, 0);
  const size = 190;
  return (
    <AbsoluteFill style={{ background: '#030507', opacity: fade }}>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 30%, rgba(47,128,255,0.35) 0%, rgba(0,0,0,0) 50%)' }} />
      <div style={{ position: 'absolute', left: width / 2 - (size * 608) / 744 / 2, top: height * 0.1 }}>
        <Symbol size={size} t={frame + 40} build={false} />
      </div>
      <div style={{ position: 'absolute', left: (width - 360) / 2, top: height * 0.1 + size + 30, width: 360 }}>
        <Img src={staticFile('brand/wordmark-dark.png')} style={{ width: '100%' }} />
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: height * 0.56,
          textAlign: 'center',
          fontFamily: ar ? DISPLAY_AR : SERIF,
          fontStyle: ar ? 'normal' : 'italic',
          fontWeight: ar ? 700 : 400,
          fontSize: ar ? 92 : 112,
          lineHeight: 1,
          direction: ar ? 'rtl' : 'ltr',
          color: '#fff',
          opacity: head,
          translate: `0px ${(1 - head) * 40}px`,
        }}
      >
        {T.ctaHead}
      </div>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: height * 0.56 + 150,
          translate: '-50% 0',
          padding: '20px 46px',
          borderRadius: 99,
          background: `linear-gradient(135deg, ${C.blue}, ${C.cyan})`,
          boxShadow: '0 14px 44px rgba(47,128,255,0.5)',
          fontFamily: SANS,
          fontWeight: 600,
          fontSize: 44,
          color: '#fff',
          direction: ar ? 'rtl' : 'ltr',
          opacity: pill,
          scale: interpolate(pill, [0, 1], [0.7, 1]),
          whiteSpace: 'nowrap',
        }}
      >
        {T.ctaPill} ↓
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: height * 0.06, textAlign: 'center', fontFamily: SANS, color: '#fff', opacity: url }}>
        <div style={{ fontSize: 38, fontWeight: 600, letterSpacing: '0.02em' }}>ghassla.com</div>
        <div style={{ fontSize: 24, marginTop: 8, opacity: 0.65, direction: ar ? 'rtl' : 'ltr' }}>{T.ctaLine}</div>
      </div>
    </AbsoluteFill>
  );
};

/** The words: one to four at a time, in the middle of the frame. Sans for the telling, serif italic for the weight. */
export const Words: React.FC<{ text: string; serif?: boolean; ar: boolean; wait?: number; ink?: Shot['ink']; at?: Shot['at']; age?: number; reveal?: number[] }> = ({
  text,
  serif,
  ar,
  wait = 0,
  ink,
  at,
  age,
  reveal,
}) => {
  const now = useCurrentFrame();
  const frame = age ?? now - wait;
  if (frame < 0) return null;
  const p = tween(frame, 0, 3, 0, 1, OUT);
  const latin = /^[A-Za-z0-9 .,'’“”?:-]+$/.test(text);
  const arabic = ar && !latin;
  const font = serif ? (arabic ? DISPLAY_AR : SERIF) : SANS;
  const size = (serif ? (arabic ? 92 : 104) : arabic ? 64 : 66) * (at === 'side' ? 0.9 : 1);
  const dark = ink === 'dark';
  const plate = ink === 'plate';
  // beside a phone: the left column, or the right one in Arabic
  const side = at === 'side' ? { justifyContent: 'center', alignItems: ar ? 'flex-end' : 'flex-start', padding: '0 4%' } : null;
  const low = at === 'bottom' ? { justifyContent: 'flex-end', alignItems: 'center', paddingBottom: '7%' } : null;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', ...(side ?? {}), ...(low ?? {}) }}>
      <div
        style={{
          maxWidth: at === 'side' ? '30%' : '86%',
          background: plate && !reveal ? 'rgba(8,8,8,0.82)' : undefined,
          padding: plate && !reveal ? '10px 26px 14px' : undefined,
          borderRadius: plate && !reveal ? 12 : undefined,
          textAlign: 'center',
          direction: arabic ? 'rtl' : 'ltr',
          fontFamily: font,
          fontStyle: serif && !arabic ? 'italic' : 'normal',
          fontWeight: serif ? (arabic ? 700 : 400) : 600,
          fontSize: size,
          lineHeight: arabic ? 1.35 : 1.08,
          letterSpacing: serif || arabic ? 0 : '-0.015em',
          color: dark ? '#0d0d0d' : '#fff',
          opacity: p,
          scale: interpolate(p, [0, 1], [1.06, 1]),
          textShadow: dark ? '0 0 22px rgba(255,255,255,0.95), 0 0 6px rgba(255,255,255,0.9)' : plate ? 'none' : '0 2px 18px rgba(0,0,0,0.75), 0 0 2px rgba(0,0,0,0.6)',
          textWrap: 'balance',
        }}
      >
        {reveal
          ? text.split(' ').map((w, k, all) => (
              <span
                key={k}
                style={{
                  opacity: tween(frame, reveal[k] ?? 0, (reveal[k] ?? 0) + 2, 0, 1),
                  // on a plate, each word carries its own piece of the bar, so the bar grows as the words are spoken
                  background: plate ? 'rgba(8,8,8,0.82)' : undefined,
                  paddingTop: plate ? '0.06em' : undefined,
                  paddingBottom: plate ? '0.12em' : undefined,
                  paddingInlineStart: plate ? (k === 0 ? '0.3em' : 0) : undefined,
                  paddingInlineEnd: plate ? (k === all.length - 1 ? '0.3em' : 0) : undefined,
                  boxDecorationBreak: 'clone',
                  WebkitBoxDecorationBreak: 'clone',
                }}
              >
                {k ? ' ' : ''}
                {w}
              </span>
            ))
          : text}
      </div>
    </AbsoluteFill>
  );
};

const Chapter: React.FC<{ n: string; title: string; ar: boolean }> = ({ n, title, ar }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = spring({ frame: frame - 3, fps, config: { damping: 16, stiffness: 180 } });
  const chars = ar ? title.length : Math.min(title.length, Math.max(0, Math.floor((frame - 2) * 2.2)));
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div
        style={{
          display: 'flex',
          gap: 26,
          alignItems: 'baseline',
          direction: ar ? 'rtl' : 'ltr',
          color: '#fff',
          textShadow: '0 4px 30px rgba(0,0,0,0.6)',
        }}
      >
        <span style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 150, lineHeight: 1 }}>{n}</span>
        <span
          style={{
            fontFamily: ar ? DISPLAY_AR : SERIF,
            fontStyle: ar ? 'normal' : 'italic',
            fontWeight: ar ? 700 : 400,
            fontSize: ar ? 112 : 128,
            lineHeight: 1,
            opacity: ar ? k : 1,
            translate: ar ? `0px ${(1 - k) * 20}px` : undefined,
            whiteSpace: 'nowrap',
          }}
        >
          {ar ? title : title.slice(0, chars)}
        </span>
      </div>
    </AbsoluteFill>
  );
};

const SCENES = { chat: Chat, packages: Packages, statement: Statement } as const;

/** Old film: a little flicker and gate weave, and dust. */
const ArchiveFx: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const flick = 0.95 + random(`f${frame}`) * 0.1;
  const wx = (random(`wx${Math.floor(frame / 2)}`) - 0.5) * 5;
  const wy = (random(`wy${Math.floor(frame / 2)}`) - 0.5) * 4;
  return (
    <AbsoluteFill style={{ filter: `brightness(${flick})` }}>
      <AbsoluteFill style={{ translate: `${wx}px ${wy}px`, scale: 1.01 }}>{children}</AbsoluteFill>
      <AbsoluteFill style={{ mixBlendMode: 'screen', opacity: 0.55 }}>
        <OffthreadVideo src={staticFile('doc/clips/47285.mp4')} muted trimBefore={(frame * 7) % 200} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const ShotView: React.FC<{ shot: Shot; from: number }> = ({ shot, from }) => {
  const frame = useCurrentFrame();
  const base = React.useContext(TimelineContext);
  const ar = base.lang === 'ar';
  const v = shot.v;
  const punch = tween(frame, 0, 5, 1.05, 1, OUT);
  const glitch = shot.fx?.includes('glitch') && frame < 6;
  const flash = shot.fx?.includes('flash') ? tween(frame, 0, 5, 0.8, 0) : 0;
  const { tl, scene } = asScene(base, from, shot.d, v.k === 'scene' ? v.id : `doc-${from}`, v.k === 'scene' ? v.marks : undefined, v.k === 'scene' ? v.span : undefined);
  let picture: React.ReactNode = null;
  if (v.k === 'clip') picture = <ClipView v={v} d={shot.d} />;
  else if (v.k === 'photo') picture = <PhotoView v={v} d={shot.d} />;
  else if (v.k === 'ui') picture = <UIView v={v} d={shot.d} />;
  else if (v.k === 'phone') picture = <PhoneView v={v} />;
  else if (v.k === 'strip') picture = <StripView v={v} d={shot.d} />;
  else if (v.k === 'stamp') picture = <StampView v={v} d={shot.d} />;
  else if (v.k === 'logo') picture = <LogoView d={shot.d} />;
  else if (v.k === 'currency') picture = <CurrencyView i={v.i} />;
  else if (v.k === 'collage') picture = <CollageView />;
  else if (v.k === 'cta') picture = <CtaView d={shot.d} />;
  else if (v.k === 'black') picture = <AbsoluteFill style={{ background: '#050505' }} />;
  else if (v.k === 'scene') {
    const View = SCENES[v.id];
    picture = v.seek ? (
      <Sequence from={-v.seek} layout="none">
        <View />
      </Sequence>
    ) : (
      <View />
    );
  }
  if (shot.archive) picture = <ArchiveFx>{picture}</ArchiveFx>;
  const hold = shot.chapterFor;
  const lift = hold ? tween(frame, hold - 6, hold, 0, 1) : 0;
  const dimNow = shot.dim ? shot.dim + (Math.min(1, shot.dim + 0.3) - shot.dim) * lift : 0;
  const dimmed = shot.dim ? <AbsoluteFill style={{ filter: `brightness(${dimNow})` }}>{picture}</AbsoluteFill> : picture;
  const text = shot.text ? (ar ? shot.text.ar : shot.text.en) : null;
  return (
    <TimelineContext.Provider value={tl}>
      <SceneContext.Provider value={scene}>
        <AbsoluteFill style={{ scale: v.k === 'cta' ? 1 : punch, overflow: 'hidden', filter: glitch && frame % 2 === 0 ? 'invert(1) contrast(1.4)' : undefined }}>
          {dimmed}
          {shot.chapter && (!hold || frame < hold) ? (
            <AbsoluteFill style={{ opacity: 1 - lift }}>
              <Chapter n={shot.chapter.n} title={ar ? shot.chapter.title.ar : shot.chapter.title.en} ar={ar} />
            </AbsoluteFill>
          ) : null}
          {text ? <Words text={text} serif={shot.serif} ar={ar} wait={shot.wait} ink={shot.ink} at={shot.at} /> : null}
          {glitch ? (
            <AbsoluteFill style={{ mixBlendMode: 'difference' }}>
              {Array.from({ length: 7 }, (_, k) => (
                <div
                  key={k}
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: `${(k * 157 + frame * 53) % 100}%`,
                    height: `${1.5 + ((k * 5) % 6)}%`,
                    background: k % 2 ? '#fff' : C.cyan,
                    translate: `${(random(`g${k}${frame}${from}`) - 0.5) * 90}px 0px`,
                  }}
                />
              ))}
            </AbsoluteFill>
          ) : null}
        </AbsoluteFill>
        {flash > 0 ? <AbsoluteFill style={{ background: '#fff', opacity: flash }} /> : null}
      </SceneContext.Provider>
    </TimelineContext.Provider>
  );
};

/** The film, 4:3. `audio` is the mastered mix for this language. */
export const DocFilm: React.FC<{ lang?: Lang; audio?: boolean }> = ({ lang = 'en', audio = true }) => {
  const frame = useCurrentFrame();
  const tl = TIMELINES[lang];
  let archiveNow = false;
  const items = SHOTS.map((s, k) => {
    const start = DOC_STARTS[k];
    if (frame >= start && frame < start + s.d) archiveNow = !!s.archive;
    return (
      <Sequence key={k} from={start} durationInFrames={s.d} name={`${k} ${s.v.k}${s.text ? ` ${s.text.en}` : ''}`}>
        <ShotView shot={s} from={start} />
      </Sequence>
    );
  });
  return (
    <TimelineContext.Provider value={tl}>
      <AbsoluteFill style={{ background: '#000' }}>
        {items}
        <AbsoluteFill style={{ pointerEvents: 'none', background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 50%, rgba(0,0,0,${archiveNow ? 0.7 : 0.42}) 100%)` }} />
        <Grain opacity={archiveNow ? 0.32 : 0.16} />
        {audio ? <Audio src={staticFile(`doc/audio/mix-${lang}.wav`)} /> : null}
      </AbsoluteFill>
    </TimelineContext.Provider>
  );
};

/**
 * The vertical version: the rendered 4:3 film (public/doc/film-<lang>.mp4) in the middle of a 9:16 frame, with a
 * masthead above and the brand below. The film is rendered first because its scenes lay out for its own 1440×1080 frame.
 */
export const DocVertical: React.FC<{ lang?: Lang; film?: string; audio?: string }> = ({ lang = 'en', film, audio }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const ar = lang === 'ar';
  const T = STR[lang];
  const filmW = 1080;
  const filmH = 810;
  const top = 560;
  const title = ar ? 'كيف تُدار أفضل المغاسل في الخليج' : 'How the best laundries in the Gulf run';
  const titleIn = tween(frame, 0, 10, 0, 1, BACK);
  const progress = frame / durationInFrames;
  return (
    <AbsoluteFill style={{ background: '#050505' }}>
      <div style={{ position: 'absolute', left: 70, right: 70, top: 150, direction: ar ? 'rtl' : 'ltr', color: '#fff' }}>
        <div style={{ fontFamily: SANS, fontSize: 30, fontWeight: 600, letterSpacing: ar ? 0 : '0.28em', opacity: 0.6 }}>{ar ? 'غسلة · فيلم قصير' : 'GHASSLA · A SHORT FILM'}</div>
        <div
          style={{
            marginTop: 22,
            fontFamily: ar ? DISPLAY_AR : SERIF,
            fontStyle: ar ? 'normal' : 'italic',
            fontWeight: ar ? 700 : 400,
            fontSize: ar ? 74 : 86,
            lineHeight: ar ? 1.3 : 1.02,
            opacity: titleIn,
            translate: `0px ${(1 - titleIn) * 20}px`,
          }}
        >
          {title}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, top, width: filmW, height: filmH, overflow: 'hidden', background: '#000' }}>
        <OffthreadVideo src={staticFile(film ?? `doc/film-${lang}.mp4`)} muted style={{ width: filmW, height: filmH }} />
      </div>
      <div style={{ position: 'absolute', left: 0, top: top + filmH, height: 4, width: filmW * progress, background: C.blue }} />
      <div style={{ position: 'absolute', left: 70, right: 70, top: top + filmH + 60, direction: ar ? 'rtl' : 'ltr', fontFamily: SANS, color: '#fff', opacity: 0.55, fontSize: 30 }}>
        ghassla.com · {T.ctaPill}
      </div>
      <Audio src={staticFile(audio ?? `doc/audio/mix-${lang}.wav`)} />
    </AbsoluteFill>
  );
};
