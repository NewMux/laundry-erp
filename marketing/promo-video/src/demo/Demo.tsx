/**
 * The Arabic sales demo: a full walkthrough of Ghassla, narrated in Arabic, with English subtitles (1920×1080).
 *
 * Every screen is the real product filmed in Arabic (scripts/capture-demo.mjs, capture-demo-app.mjs), and the boxes
 * that the camera frames and the rings mark were measured on those screens (src/demo/boxes.json). The edit follows the
 * narrator word by word: src/demo/timing.json (scripts/demo_timing.py) places every word on the timeline, and the
 * scenes below cut, zoom and mark on those words. The sound is scripts/demo_mix.py's mix of the same timeline.
 */
import React from 'react';
import { AbsoluteFill, Easing, Img, staticFile, useCurrentFrame } from 'remotion';
import { Audio } from '@remotion/media';
import timingJson from './timing.json';
import boxesJson from './boxes.json';
import { C, OUT, SANS } from '../theme';
import { Cursor, Grain, NavyBg, Phone } from '../components/kit';

export const DEMO_FPS = 30;
type Timing = {
  total: number;
  frames: number;
  sections: { id: string; at: number; from: number; to: number }[];
  cues: { section: string; en: string; from: number; to: number }[];
  words: [string, number, number, string][];
};
const T = timingJson as unknown as Timing;
export const DEMO_FRAMES = T.frames;
const XF = 0.3; // crossfade between scenes, seconds

// ── The narration's clock ───────────────────────────────────────────────────────────────────────
const strip = (s: string) => s.replace(/[ً-ْٰ]/g, '');
/** When the narrator says the nth word of a section that starts with `word` (seconds). */
function w(section: string, word: string, nth = 0): number {
  const hits = T.words.filter((x) => x[3] === section && strip(x[0]).startsWith(strip(word)));
  if (!hits[nth]) throw new Error(`demo: no "${word}" (#${nth}) in ${section}`);
  return hits[nth][1];
}
const sec = (id: string) => T.sections.find((s) => s.id === id)!.at;

// ── Boxes on the screens (CSS px of the filmed page) ────────────────────────────────────────────
type Box = { x: number; y: number; w: number; h: number };
const BX = boxesJson as unknown as Record<string, Record<string, Box | null>>;
function bx(group: string, key: string): Box {
  const b = BX[group]?.[key];
  if (!b) throw new Error(`demo: no box ${group}.${key}`);
  return b;
}
const box = (x: number, y: number, wd: number, h: number): Box => ({ x, y, w: wd, h });
const union = (...bs: Box[]): Box => {
  const x0 = Math.min(...bs.map((b) => b.x));
  const y0 = Math.min(...bs.map((b) => b.y));
  const x1 = Math.max(...bs.map((b) => b.x + b.w));
  const y1 = Math.max(...bs.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
const mid = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];

// ── Camera ──────────────────────────────────────────────────────────────────────────────────────
type Cam = { x: number; y: number; z: number };
type Key = { t: number; cam: Cam; d?: number };
const ease = Easing.inOut(Easing.cubic);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mixCam = (a: Cam, b: Cam, p: number): Cam => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, z: a.z * Math.pow(b.z / a.z, p) });
function camAt(t: number, keys: Key[]): Cam {
  let base = keys[0].cam;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (t < k.t) break;
    const d = k.d ?? 1.0;
    const next = keys[i + 1];
    if (next && t >= next.t) {
      base = mixCam(base, k.cam, ease(clamp01((next.t - k.t) / d)));
      continue;
    }
    return mixCam(base, k.cam, ease(clamp01((t - k.t) / d)));
  }
  return base;
}

/** Where a screen sits on the 1920×1080 stage: `base` px per CSS px at zoom 1, the anchor the camera's point lands on. */
type Space = { w: number; h: number; base: number; ax: number; ay: number; off: number; clampEdges: boolean };
const DESK: Space = { w: 1440, h: 900, base: 1, ax: 960, ay: 525, off: 0, clampEdges: true };
const PHONE: Space = { w: 393, h: 823, base: 1.07, ax: 640, ay: 525, off: 14.48, clampEdges: false };
type Placed = { s: number; tx: number; ty: number; map: (b: Box) => Box; pt: (x: number, y: number) => [number, number] };
function place(sp: Space, cam: Cam): Placed {
  const s = sp.base * cam.z;
  let { x, y } = cam;
  if (sp.clampEdges) {
    const lo = (a: number, size: number) => Math.min(a / s, size / 2);
    const hi = (a: number, stage: number, size: number) => Math.max(size - (stage - a) / s, size / 2);
    x = Math.min(Math.max(x, lo(sp.ax, sp.w)), hi(sp.ax, 1920, sp.w));
    y = Math.min(Math.max(y, lo(sp.ay, sp.h)), hi(sp.ay, 1080, sp.h));
  }
  const tx = sp.ax - (sp.off + x) * s;
  const ty = sp.ay - (sp.off + y) * s;
  return {
    s,
    tx,
    ty,
    map: (b) => ({ x: tx + (sp.off + b.x) * s, y: ty + (sp.off + b.y) * s, w: b.w * s, h: b.h * s }),
    pt: (px, py) => [tx + (sp.off + px) * s, ty + (sp.off + py) * s],
  };
}
/** A camera that frames a box with room around it, no closer than `max`. */
function fit(b: Box, sp: Space = DESK, room = 1.3, max = 2.1, view = { w: 1700, h: 860 }): Cam {
  const z = Math.max(1, Math.min(max, view.w / (b.w * room * sp.base), view.h / (b.h * room * sp.base)));
  const [x, y] = mid(b);
  return { x, y, z };
}
const DESK_FULL: Cam = { x: 720, y: 450, z: 1 };
const PHONE_FULL: Cam = { x: 196.5, y: 411.5, z: 1 };

// ── Scenes ──────────────────────────────────────────────────────────────────────────────────────
type Mark = { from: number; to: number; box: Box; spot?: boolean };
type Pt = { t: number; x: number; y: number; click?: boolean };
type Swap = [number, string];
type Bubble = { from: number; to: number; kind: 'message' | 'receipt' };
type Head = [number, string, string];
type Notif = { from: number; to: number; title: string; body: string };
type Scene =
  | { kind: 'title'; from: number; to: number }
  | { kind: 'split'; from: number; to: number }
  | { kind: 'desk'; from: number; to: number; img: string; swaps?: Swap[]; keys: Key[]; marks?: Mark[]; cursor?: Pt[]; bubbles?: Bubble[] }
  | { kind: 'phone'; from: number; to: number; img: string; swaps?: Swap[]; keys?: Key[]; marks?: Mark[]; taps?: Pt[]; heads?: Head[]; notif?: Notif }
  | { kind: 'receipt'; from: number; to: number }
  | { kind: 'docs'; from: number; to: number }
  | { kind: 'langs'; from: number; to: number }
  | { kind: 'end'; from: number; to: number };

const D = (f: string) => `demo/${f}.jpg`;
const S = (f: string) => `shots/${f}.jpg`;

function buildScenes(): Scene[] {
  const sc: Scene[] = [];
  const end = (id: string) => sec(id) - 0.25;

  // Intro: the name, then the counter and the customer's phone.
  const splitAt = w('intro', 'من') - 0.2;
  sc.push({ kind: 'title', from: 0, to: splitAt });
  sc.push({ kind: 'split', from: splitAt, to: sec('dashboard') - 0.6 });

  // 1 · Dashboard
  {
    const s = 'dashboard';
    const today = union(bx('dash', 'orders'), bx('dash', 'sales'), bx('dash', 'cash'), bx('dash', 'ready'));
    const month = union(bx('dash', 'profit'), bx('dash', 'trend'));
    sc.push({
      kind: 'desk',
      from: sec('dashboard') - 0.6,
      to: end('counter'),
      img: D('dash'),
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'طلبات') - 0.6, cam: fit(today, DESK, 1.12), d: 1.1 },
        { t: w(s, 'وتحتها') - 0.1, cam: fit(month, DESK, 1.1), d: 1.2 },
      ],
      marks: [
        { from: w(s, 'طلبات'), to: w(s, 'والمبيعات'), box: bx('dash', 'orders'), spot: true },
        { from: w(s, 'والمبيعات'), to: w(s, 'والنقد'), box: bx('dash', 'sales'), spot: true },
        { from: w(s, 'والنقد'), to: w(s, 'والطلبات'), box: bx('dash', 'cash'), spot: true },
        { from: w(s, 'والطلبات'), to: w(s, 'وتحتها'), box: bx('dash', 'ready'), spot: true },
        { from: w(s, 'ربح'), to: w(s, 'الإيرادات'), box: bx('dash', 'profit'), spot: true },
        { from: w(s, 'الإيرادات'), to: end('counter'), box: bx('dash', 'trend'), spot: true },
      ],
    });
  }

  // 2 · The counter
  {
    const s = 'counter';
    const cart = box(10, 100, 420, 236);
    const picks: [string, number][] = [
      ['pick1', w(s, 'ثلاثة')],
      ['pick2', w(s, 'ثلاثة') + 0.32],
      ['pick3', w(s, 'ثلاثة') + 0.64],
      ['pick4', w(s, 'وغترتان')],
      ['pick5', w(s, 'وغترتان') + 0.34],
      ['pick6', w(s, 'وقميص')],
      ['pick7', w(s, 'وبنطلون')],
    ];
    const toggle = box(290, 652, 136, 30); // with items in the cart (measured on pos-4-express)
    const totals = box(22, 728, 404, 102);
    const fee = box(22, 751, 404, 24);
    const tExpress = w(s, 'فعل');
    sc.push({
      kind: 'desk',
      from: end('counter'),
      to: end('payment'),
      img: D('pos-0'),
      swaps: [
        [w(s, 'رقم') + 0.1, D('pos-1-typed')],
        [w(s, 'فيظهر'), D('pos-2-customer')],
        ...picks.map(([, t], i): Swap => [t + 0.08, D(`pos-3-pick${i + 1}`)]),
        [tExpress + 0.1, D('pos-4-express')],
      ],
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'اكتب') - 0.5, cam: fit(union(bx('pos', 'customer'), bx('pos', 'tabs')), DESK, 1.15, 1.8), d: 1.0 },
        { t: w(s, 'اضغط') - 0.4, cam: fit(union(cart, bx('pos', 'pick1'), bx('pos', 'pick7'), box(452, 380, 100, 80)), DESK, 1.08), d: 1.1 },
        { t: w(s, 'الأسعار') - 0.4, cam: fit(cart, DESK, 1.2, 1.9), d: 1.0 },
        { t: w(s, 'والضريبة') - 0.3, cam: fit(union(toggle, totals), DESK, 1.4, 1.9), d: 1.0 },
      ],
      marks: [
        { from: w(s, 'اكتب'), to: w(s, 'فيظهر'), box: bx('pos', 'mobile'), spot: true },
        { from: w(s, 'فيظهر'), to: w(s, 'اختر'), box: bx('pos', 'customer'), spot: true },
        { from: w(s, 'اختر'), to: w(s, 'اضغط'), box: bx('pos', 'tabs'), spot: true },
        ...picks.map(([k, t]): Mark => ({ from: t, to: t + 0.55, box: bx('pos', k) })),
        { from: w(s, 'الأسعار'), to: w(s, 'والضريبة'), box: cart, spot: true },
        { from: w(s, 'والضريبة'), to: w(s, 'والعميل'), box: totals, spot: true },
        { from: w(s, 'مستعجل'), to: w(s, 'وتضاف'), box: toggle, spot: true },
        { from: w(s, 'وتضاف'), to: end('payment'), box: fee, spot: true },
      ],
      cursor: [
        { t: w(s, 'اكتب') - 0.2, x: 880, y: 140 },
        { t: w(s, 'اكتب') + 0.25, x: 960, y: 92, click: true },
        { t: w(s, 'اضغط'), x: 900, y: 430 },
        ...picks.map(([k, t]): Pt => ({ t, x: mid(bx('pos', k))[0], y: mid(bx('pos', k))[1] + 10, click: true })),
        { t: tExpress, x: 401, y: 666, click: true },
      ],
    });
  }

  // 3 · Payment
  {
    const s = 'payment';
    const tCash = w(s, 'لاحقا') + 0.4;
    sc.push({
      kind: 'desk',
      from: end('payment'),
      to: sec('receipt') + 0.35,
      img: D('pos-5-paymodal'),
      swaps: [
        [tCash + 0.05, D('pos-6-cash')],
        [tCash + 0.45, D('pos-7-success')],
      ],
      keys: [
        { t: 0, cam: fit(box(384, 263, 672, 373), DESK, 1.25) },
        { t: tCash + 0.4, cam: fit(box(497, 290, 446, 300), DESK, 1.45), d: 0.7 },
      ],
      marks: [
        { from: w(s, 'نقدا'), to: w(s, 'بالبطاقة'), box: bx('pos', 'cash'), spot: true },
        { from: w(s, 'بالبطاقة'), to: w(s, 'بنفت'), box: bx('pos', 'card'), spot: true },
        { from: w(s, 'بنفت'), to: w(s, 'احفظ') - 0.1, box: box(564, 440, 152, 76), spot: true },
        { from: w(s, 'احفظ'), to: tCash - 0.15, box: box(404, 577, 167, 48), spot: true },
        { from: tCash + 0.6, to: sec('receipt') + 0.35, box: union(bx('pos', 'printReceipt'), bx('pos', 'printTags')), spot: true },
      ],
      cursor: [
        { t: w(s, 'نقدا') - 0.2, x: 960, y: 500 },
        { t: w(s, 'بالبطاقة'), x: 800, y: 500 },
        { t: w(s, 'بنفت'), x: 640, y: 500 },
        { t: w(s, 'احفظ'), x: 490, y: 603 },
        { t: tCash, x: 960, y: 478, click: true },
        { t: tCash + 0.38, x: 441, y: 686, click: true },
        { t: sec('receipt') + 0.1, x: 820, y: 476, click: true },
      ],
    });
  }

  // 4 · Receipt and tags
  sc.push({ kind: 'receipt', from: sec('receipt') + 0.35, to: end('floor') });

  // 5 · On the floor: a worker's phone scans the tags
  {
    const s = 'floor';
    const camBox = box(14, 196, 362, 254);
    sc.push({
      kind: 'phone',
      from: end('floor'),
      to: end('board'),
      img: D('scan-0'),
      swaps: [
        [w(s, 'الغسيل'), D('scan-1')],
        [w(s, 'الكي'), D('scan-2')],
        [w(s, 'جاهز'), D('scan-3')],
      ],
      heads: [
        [0, 'يمسح العامل الملصق', 'A worker scans the tag'],
        [w(s, 'فتنتقل'), 'فينتقل إلى خطوته التالية', 'and it moves to its next step'],
      ],
      marks: [
        { from: w(s, 'بكاميرا'), to: w(s, 'بقارئ'), box: camBox, spot: true },
        { from: w(s, 'بقارئ'), to: w(s, 'الغسيل'), box: bx('scan', 'input'), spot: true },
        { from: w(s, 'الغسيل'), to: end('board'), box: bx('scan', 'result'), spot: true },
      ],
      taps: [
        { t: w(s, 'بكاميرا') + 0.3, x: 195, y: 325 },
        { t: w(s, 'بقارئ') + 0.3, x: 195, y: 521 },
      ],
    });
  }

  // 6 · The order board
  {
    const s = 'board';
    const adv = bx('board', 'advance');
    const tClick = w(s, 'واحدة');
    sc.push({
      kind: 'desk',
      from: end('board'),
      to: end('whatsapp'),
      img: D('board'),
      swaps: [[tClick + 0.1, D('board-moved')]],
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'أين'), cam: { x: 1010, y: 430, z: 1.32 }, d: 1.0 },
        { t: w(s, 'والمستعجل') - 0.2, cam: { x: 760, y: 400, z: 1.32 }, d: 0.9 },
        { t: w(s, 'وبضغطة') - 0.4, cam: fit(box(612, 150, 570, 330), DESK, 1.1, 1.7), d: 0.9 },
      ],
      marks: [
        { from: w(s, 'والمستعجل'), to: w(s, 'وبضغطة') - 0.2, box: box(614, 187, 262, 150), spot: true },
        { from: w(s, 'وبضغطة'), to: tClick + 0.1, box: box(897, 187, 262, 150) },
        { from: tClick + 0.35, to: end('whatsapp'), box: box(905, 156, 30, 24) },
        { from: tClick + 0.35, to: end('whatsapp'), box: box(614, 156, 38, 24) },
      ],
      cursor: [
        { t: w(s, 'وبضغطة') - 0.1, x: 980, y: 330 },
        { t: tClick, x: adv.x + adv.w / 2, y: adv.y + adv.h / 2, click: true },
        { t: tClick + 0.9, x: 860, y: 330 },
      ],
    });
  }

  // 7 · Telling the customer on WhatsApp
  {
    const s = 'whatsapp';
    const ready = bx('orderReady', 'whatsapp');
    const receipt = bx('orderReady', 'receipt');
    sc.push({
      kind: 'desk',
      from: end('whatsapp'),
      to: end('app'),
      img: D('order-ready'),
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'اضغط') - 0.6, cam: { x: 560, y: 300, z: 1.4 }, d: 1.0 },
      ],
      marks: [
        { from: w(s, 'الطلب') - 0.2, to: w(s, 'اضغط'), box: bx('orderReady', 'status') },
        { from: w(s, 'اضغط'), to: w(s, 'وبضغطة'), box: ready, spot: true },
        { from: w(s, 'وبضغطة'), to: end('app'), box: receipt, spot: true },
      ],
      cursor: [
        { t: w(s, 'اضغط') - 0.3, x: 700, y: 330 },
        { t: w(s, 'واتساب'), x: ready.x + ready.w / 2, y: ready.y + ready.h / 2, click: true },
        { t: w(s, 'وبضغطة') + 0.1, x: receipt.x + receipt.w / 2, y: receipt.y + receipt.h / 2 },
        { t: w(s, 'ترسل'), x: receipt.x + receipt.w / 2, y: receipt.y + receipt.h / 2, click: true },
      ],
      bubbles: [
        { from: w(s, 'فيفتح'), to: w(s, 'وبضغطة'), kind: 'message' },
        { from: w(s, 'ترسل') + 0.2, to: end('app') + 0.3, kind: 'receipt' },
      ],
    });
  }

  // 8 · The customer app: join, prices, order, tracking
  {
    const s = 'app';
    const title = box(120, 214, 258, 46);
    sc.push({
      kind: 'phone',
      from: end('app'),
      to: end('pickup'),
      img: S('app-ar-00-welcome'),
      swaps: [
        [w(s, 'برمز') - 0.2, S('app-ar-01-code')],
        [w(s, 'يرون'), S('app-ar-06-prices')],
        [w(s, 'ويطلبون'), D('app-00-items')],
        [w(s, 'يوصلون'), D('app-01-checkout-top')],
        [w(s, 'يحجزون') - 0.1, S('ar/app-live-01-checkout')],
        [w(s, 'استلمنا') - 0.3, D('app-02-placed')],
        [w(s, 'قيد'), D('app-03-washing')],
        [w(s, 'قيد', 1), D('app-04-ironing')],
        [w(s, 'جاهز'), D('app-05-ready')],
      ],
      heads: [
        [0, 'ينضمّون برمز مغسلتك', 'They join with your shop’s code'],
        [w(s, 'يرون'), 'أسعارك في جوالهم', 'Your prices on their phone'],
        [w(s, 'ويطلبون'), 'ويطلبون من التطبيق', 'They order in the app'],
        [w(s, 'يوصلون'), 'يوصلونها بأنفسهم…', 'Drop it off themselves…'],
        [w(s, 'يحجزون') - 0.1, '…أو يحجزون سائقًا', '…or book a driver'],
        [w(s, 'ثم'), 'ويتابعون كل خطوة', 'And follow every step'],
        [w(s, 'ويصلهم'), 'مع إشعار في اللحظات المهمة', 'With a notification when it matters'],
      ],
      marks: [
        { from: w(s, 'برمز'), to: w(s, 'يرون'), box: box(70, 196, 292, 54), spot: true },
        { from: w(s, 'يوصلون') + 0.15, to: w(s, 'يحجزون') - 0.2, box: bx('app', 'dropoff'), spot: true },
        { from: w(s, 'يحجزون') + 0.1, to: w(s, 'الوقت'), box: box(16, 206, 361, 60), spot: true },
        { from: w(s, 'الوقت'), to: w(s, 'ثم') - 0.1, box: box(16, 572, 361, 60), spot: true },
        { from: w(s, 'استلمنا'), to: w(s, 'قيد'), box: title },
        { from: w(s, 'قيد'), to: w(s, 'قيد', 1), box: title },
        { from: w(s, 'قيد', 1), to: w(s, 'جاهز'), box: title },
        { from: w(s, 'جاهز'), to: w(s, 'ويصلهم'), box: title },
      ],
      notif: {
        from: w(s, 'ويصلهم') + 0.1,
        to: end('pickup') + 0.2,
        title: 'جاهز للاستلام',
        body: 'الطلب PF-8311 جاهز لدى مغسلة اللؤلؤة الطازجة. قادم بالسيارة؟ اضغط «أنا بالخارج» عند وصولك.',
      },
    });
  }

  // 9 · Collection: the pickup pass, and "I'm outside"
  {
    const s = 'pickup';
    const qr = bx('app', 'passQr');
    const outside = box(20, 636, 353, 52);
    sc.push({
      kind: 'phone',
      from: end('pickup'),
      to: end('packages'),
      img: D('app-06-home-ready'),
      swaps: [
        [w(s, 'تذكرة') + 0.45, D('app-07-pass')],
        [w(s, 'أنا') + 0.35, D('app-08-arrived')],
        [w(s, 'رقم') + 0.35, D('app-09-plate')],
        [w(s, 'فيعرف') + 0.1, D('app-10-sent')],
      ],
      keys: [
        { t: 0, cam: PHONE_FULL },
        { t: w(s, 'برمز') - 0.3, cam: { x: qr.x + qr.w / 2, y: qr.y + qr.h / 2, z: 1.45 }, d: 0.9 },
        { t: w(s, 'وإن') - 0.1, cam: PHONE_FULL, d: 0.9 },
      ],
      heads: [
        [0, 'تذكرة استلام برمز QR', 'A QR pickup pass'],
        [w(s, 'وإن'), 'ينتظر في سيارته؟', 'Waiting in the car?'],
        [w(s, 'يضغط'), '«أنا بالخارج»', '“I’m outside”'],
        [w(s, 'فيعرف'), 'وموظفك يحضر الطلب إليه', 'Your staff bring the order out'],
      ],
      marks: [
        { from: w(s, 'يعرض'), to: w(s, 'تذكرة') + 0.4, box: bx('app', 'showPass'), spot: true },
        { from: w(s, 'برمز'), to: w(s, 'وإن'), box: qr },
        { from: w(s, 'يضغط') - 0.2, to: w(s, 'أنا') + 0.3, box: outside, spot: true },
        { from: w(s, 'ويكتب'), to: w(s, 'فيعرف'), box: bx('app', 'plate'), spot: true },
        { from: w(s, 'فيعرف') + 0.2, to: end('packages'), box: box(16, 640, 361, 132), spot: true },
      ],
      taps: [
        { t: w(s, 'تذكرة') + 0.25, x: 134, y: 489 },
        { t: w(s, 'أنا') + 0.15, x: 196, y: 662 },
        { t: w(s, 'رقم') + 0.15, x: 196, y: 207 },
        { t: w(s, 'سيارته', 1) + 0.25, x: 196, y: 279 },
      ],
    });
  }

  // 10 · Packages and the wallet
  {
    const s = 'packages';
    const tApp = w(s, 'التطبيق') - 0.35;
    sc.push({
      kind: 'desk',
      from: end('packages'),
      to: tApp,
      img: D('packages'),
      swaps: [[w(s, 'ورصيد') - 0.1, D('customer')]],
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'باقات') - 0.4, cam: fit(box(24, 176, 916, 276), DESK, 1.15), d: 1.0 },
        { t: w(s, 'ورصيد') - 0.1, cam: fit(union(bx('customer', 'prepaid'), box(330, 174, 820, 104)), DESK, 1.15, 1.9), d: 0.9 },
      ],
      marks: [
        { from: w(s, '30'), to: w(s, 'أو'), box: bx('packages', 'items'), spot: true },
        { from: w(s, 'ادفع'), to: w(s, 'ورصيد') - 0.2, box: bx('packages', 'credit'), spot: true },
        { from: w(s, 'محفظة'), to: tApp, box: bx('customer', 'prepaid'), spot: true },
      ],
    });
    sc.push({
      kind: 'phone',
      from: tApp,
      to: end('accounts'),
      img: S('app-ar-05-wallet'),
      heads: [[0, 'ويدفعون من رصيدهم', 'And pay from their balance']],
      marks: [{ from: tApp + 0.3, to: end('accounts'), box: box(18, 72, 357, 215), spot: true }],
    });
  }

  // 11 · Hotels and companies: credit accounts, statements and tax invoices
  {
    const s = 'accounts';
    const tDocs = w(s, 'وكشف') + 0.55;
    const st = bx('hotel', 'statement');
    sc.push({
      kind: 'desk',
      from: end('accounts'),
      to: tDocs,
      img: D('hotel'),
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'حساب') - 0.4, cam: fit(union(bx('hotel', 'credit'), bx('hotel', 'due'), st), DESK, 1.08), d: 0.9 },
      ],
      marks: [
        { from: w(s, 'حساب'), to: w(s, 'بحد'), box: bx('hotel', 'credit'), spot: true },
        { from: w(s, 'بحد'), to: w(s, 'وكشف'), box: bx('hotel', 'due'), spot: true },
        { from: w(s, 'وكشف'), to: tDocs, box: st, spot: true },
      ],
      cursor: [
        { t: w(s, 'بحد'), x: 400, y: 320 },
        { t: w(s, 'وكشف') + 0.3, x: st.x + st.w / 2, y: st.y + st.h / 2, click: true },
      ],
    });
    sc.push({ kind: 'docs', from: tDocs, to: end('closing') });
  }

  // 12 · Closing the till
  {
    const s = 'closing';
    const diff = box(193, 296, 382, 48);
    sc.push({
      kind: 'desk',
      from: end('closing'),
      to: end('reports'),
      img: D('cash-counted'),
      swaps: [[w(s, 'واسم') - 0.1, D('cash-closed')]],
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'النظام') - 0.5, cam: fit(union(bx('cash', 'expected'), bx('cash', 'counted'), bx('cash', 'reason')), DESK, 1.1), d: 1.0 },
        { t: w(s, 'واسم') - 0.1, cam: fit(box(177, 204, 830, 550), DESK, 1.08), d: 0.9 },
      ],
      marks: [
        { from: w(s, 'النقد'), to: w(s, 'وأنت'), box: bx('cash', 'expected'), spot: true },
        { from: w(s, 'وأنت'), to: w(s, 'وأي'), box: bx('cash', 'counted'), spot: true },
        { from: w(s, 'وأي'), to: w(s, 'واسم') - 0.15, box: union(diff, bx('cash', 'reason')), spot: true },
        { from: w(s, 'واسم') + 0.2, to: w(s, 'فلا'), box: box(360, 383, 222, 26), spot: true },
        { from: w(s, 'فلا'), to: end('reports'), box: box(193, 716, 814, 38), spot: true },
      ],
    });
  }

  // 13 · Reports
  {
    const s = 'reports';
    sc.push({
      kind: 'desk',
      from: end('reports'),
      to: end('staff'),
      img: D('reports'),
      swaps: [
        [w(s, 'والخدمة') - 0.05, D('rpt-service')],
        [w(s, 'والأرباح') - 0.05, D('rpt-pnl')],
        [w(s, 'وتقرير') - 0.05, D('rpt-vat')],
      ],
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'المبيعات') - 0.5, cam: fit(box(560, 140, 640, 520), DESK, 1.0, 1.6), d: 0.9 },
        { t: w(s, 'والخدمة') - 0.05, cam: fit(box(30, 140, 1160, 360), DESK, 1.0, 1.6), d: 0.8 },
        { t: w(s, 'والأرباح') - 0.05, cam: fit(box(24, 230, 880, 520), DESK, 1.05), d: 0.8 },
        { t: w(s, 'وتقرير') - 0.05, cam: fit(box(24, 120, 880, 390), DESK, 1.05), d: 0.8 },
      ],
      marks: [
        { from: w(s, 'حسب'), to: w(s, 'والخدمة'), box: bx('reports', 'byDay'), spot: true },
        { from: w(s, 'والخدمة'), to: w(s, 'والكاشير'), box: bx('rptService', 'table'), spot: true },
        { from: w(s, 'والكاشير'), to: w(s, 'والأرباح'), box: bx('reports', 'byCashier'), spot: true },
        { from: w(s, 'والأرباح'), to: w(s, 'والمصروفات'), box: union(bx('rptPnl', 'revenue'), bx('rptPnl', 'profit')), spot: true },
        { from: w(s, 'والمصروفات'), to: w(s, 'وتقرير'), box: bx('rptPnl', 'byCategory'), spot: true },
        { from: w(s, 'وتقرير'), to: w(s, 'إكسل'), box: union(bx('rptVat', 'table'), box(30, 230, 860, 120)), spot: true },
        { from: w(s, 'إكسل'), to: w(s, 'بي'), box: bx('rptVat', 'excel'), spot: true },
        { from: w(s, 'بي'), to: end('staff'), box: bx('rptVat', 'pdf'), spot: true },
      ],
    });
  }

  // 14 · Staff
  {
    const s = 'staff';
    const payroll = box(49, 155, 846, 318);
    sc.push({
      kind: 'desk',
      from: end('staff'),
      to: end('language'),
      img: D('attendance'),
      swaps: [
        [w(s, 'وكشف') - 0.05, D('payroll')],
        [w(s, 'وصلاحيات') - 0.05, D('roles')],
        [w(s, 'فلا') + 0.1, D('pos-0')],
      ],
      keys: [
        { t: 0, cam: DESK_FULL },
        { t: w(s, 'الحضور') - 0.5, cam: fit(bx('attendance', 'table'), DESK, 1.08, 1.6), d: 0.9 },
        { t: w(s, 'وكشف') - 0.05, cam: fit(payroll, DESK, 1.08), d: 0.8 },
        { t: w(s, 'وصلاحيات') - 0.05, cam: fit(union(bx('roles', 'tabs'), bx('roles', 'table')), DESK, 1.02, 1.3), d: 0.8 },
        { t: w(s, 'فلا') + 0.1, cam: { x: 1100, y: 450, z: 1.12 }, d: 0.8 },
      ],
      marks: [
        { from: w(s, 'الحضور'), to: w(s, 'وكشف'), box: bx('attendance', 'table'), spot: true },
        { from: w(s, 'وكشف') + 0.1, to: w(s, 'وصلاحيات'), box: payroll, spot: true },
        { from: w(s, 'وصلاحيات') + 0.1, to: w(s, 'دور') + 0.3, box: bx('roles', 'tabs'), spot: true },
        { from: w(s, 'الكاشير'), to: end('language'), box: bx('cashier', 'nav'), spot: true },
      ],
    });
  }

  sc.push({ kind: 'langs', from: end('language'), to: end('cta') });
  sc.push({ kind: 'end', from: end('cta'), to: T.total });
  return sc;
}
const SCENES = buildScenes();

const CHAPTERS: Record<string, [string, string]> = {
  dashboard: ['لوحة التحكم', 'Dashboard'],
  counter: ['الكاونتر', 'At the counter'],
  payment: ['الدفع', 'Payment'],
  receipt: ['الإيصال والملصقات', 'Receipt & tags'],
  floor: ['المسح', 'Scanning'],
  board: ['لوحة الطلبات', 'Order board'],
  whatsapp: ['واتساب', 'WhatsApp'],
  app: ['تطبيق العملاء', 'Customer app'],
  pickup: ['الاستلام', 'Collection'],
  packages: ['الباقات والرصيد', 'Packages & wallet'],
  accounts: ['حسابات الشركات', 'Business accounts'],
  closing: ['إقفال الصندوق', 'Closing the till'],
  reports: ['التقارير', 'Reports'],
  staff: ['الموظفون', 'Staff'],
  language: ['عربي وإنجليزي', 'Arabic & English'],
};

// ── Pieces ──────────────────────────────────────────────────────────────────────────────────────
/** The image of the moment, cross-fading into the next one. */
function layers(t: number, from: number, img: string, swaps: Swap[] = []): { src: string; o: number }[] {
  const all: Swap[] = [[from - 10, img], ...swaps];
  let i = 0;
  while (i + 1 < all.length && t >= all[i + 1][0]) i++;
  const p = clamp01((t - all[i][0]) / 0.22);
  const out = [{ src: all[i][1], o: i === 0 ? 1 : p }];
  if (i > 0 && p < 1) out.unshift({ src: all[i - 1][1], o: 1 });
  return out;
}

const Ring: React.FC<{ r: Box; t: number; m: Mark; radius?: number }> = ({ r, t, m, radius = 12 }) => {
  const a = clamp01((t - m.from) / 0.25);
  const d = clamp01((t - m.to) / 0.2);
  const o = a * (1 - d);
  if (o <= 0) return null;
  const sc = 1 + 0.08 * (1 - OUT(a));
  const p = 7;
  return (
    <div
      style={{
        position: 'absolute',
        left: r.x - p,
        top: r.y - p,
        width: r.w + 2 * p,
        height: r.h + 2 * p,
        borderRadius: radius,
        border: `4px solid ${C.cyan}`,
        boxShadow: `0 0 0 3px rgba(62,200,240,0.22), 0 0 26px rgba(62,200,240,0.55)`,
        opacity: o,
        scale: sc,
      }}
    />
  );
};

/** Dims everything but the marked box. */
const Spot: React.FC<{ r: Box; o: number }> = ({ r, o }) => {
  if (o <= 0) return null;
  const p = 7;
  const x = r.x - p;
  const y = r.y - p;
  const wd = r.w + 2 * p;
  const h = r.h + 2 * p;
  const k = 12;
  const hole = `M${x + k},${y} H${x + wd - k} Q${x + wd},${y} ${x + wd},${y + k} V${y + h - k} Q${x + wd},${y + h} ${x + wd - k},${y + h} H${x + k} Q${x},${y + h} ${x},${y + h - k} V${y + k} Q${x},${y} ${x + k},${y} Z`;
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, opacity: o }}>
      <path d={`M0,0 H1920 V1080 H0 Z ${hole}`} fill="rgba(3,8,20,0.5)" fillRule="evenodd" />
    </svg>
  );
};

const Marks: React.FC<{ t: number; marks?: Mark[]; map: (b: Box) => Box }> = ({ t, marks, map }) => {
  if (!marks) return null;
  const live = marks.filter((m) => t >= m.from - 0.05 && t <= m.to + 0.25);
  const spot = live.filter((m) => m.spot).pop();
  const so = spot ? clamp01((t - spot.from) / 0.3) * (1 - clamp01((t - spot.to) / 0.25)) : 0;
  return (
    <>
      {spot ? <Spot r={map(spot.box)} o={so} /> : null}
      {live.map((m, i) => (
        <Ring key={i} r={map(m.box)} t={t} m={m} />
      ))}
    </>
  );
};

/** The pointer: glides to each point in the half second before it, clicks on arrival. */
const Pointer: React.FC<{ t: number; pts?: Pt[]; pt: (x: number, y: number) => [number, number] }> = ({ t, pts, pt }) => {
  const frame = useCurrentFrame();
  if (!pts?.length || t < pts[0].t - 0.4) return null;
  let i = 0;
  while (i + 1 < pts.length && t >= pts[i + 1].t - 0.5) i++;
  const a = pts[i];
  const b = pts[i + 1];
  let x = a.x;
  let y = a.y;
  if (b && t >= b.t - 0.5) {
    const p = ease(clamp01((t - (b.t - 0.5)) / 0.5));
    x = a.x + (b.x - a.x) * p;
    y = a.y + (b.y - a.y) * p;
  }
  const [sx, sy] = pt(x, y);
  const clicks = pts.filter((q) => q.click && Math.round(q.t * DEMO_FPS) <= frame + 2);
  const click = clicks.length ? Math.round(clicks[clicks.length - 1].t * DEMO_FPS) : undefined;
  const o = clamp01((t - (pts[0].t - 0.4)) / 0.3);
  return <Cursor x={sx} y={sy} click={click} size={44} opacity={o} />;
};

/** A finger tap on a phone screen. */
const Taps: React.FC<{ t: number; taps?: Pt[]; pt: (x: number, y: number) => [number, number] }> = ({ t, taps, pt }) => (
  <>
    {(taps ?? []).map((q, i) => {
      const k = (t - q.t) / 0.5;
      if (k < -0.3 || k > 1) return null;
      const [x, y] = pt(q.x, q.y);
      const dot = k < 0 ? clamp01((k + 0.3) / 0.3) : 1 - clamp01((k - 0.4) / 0.6);
      const ring = clamp01(k);
      return (
        <React.Fragment key={i}>
          <div style={{ position: 'absolute', left: x - 22, top: y - 22, width: 44, height: 44, borderRadius: 99, background: 'rgba(255,255,255,0.55)', border: `3px solid ${C.blue}`, opacity: dot }} />
          {k >= 0 ? (
            <div style={{ position: 'absolute', left: x - 22 - 26 * ring, top: y - 22 - 26 * ring, width: 44 + 52 * ring, height: 44 + 52 * ring, borderRadius: 99, border: `3px solid ${C.cyan}`, opacity: 1 - ring }} />
          ) : null}
        </React.Fragment>
      );
    })}
  </>
);

const fadeIn = (t: number, from: number) => clamp01((t - (from - XF)) / XF);

// ── Scene views ─────────────────────────────────────────────────────────────────────────────────
const DeskView: React.FC<{ s: Extract<Scene, { kind: 'desk' }>; t: number }> = ({ s, t }) => {
  const rel = t - s.from;
  const keys = s.keys.map((k) => ({ ...k, t: k.t === 0 ? -1 : k.t - s.from }));
  const P = place(DESK, camAt(rel, keys));
  const L = layers(t, s.from, s.img, s.swaps);
  return (
    <AbsoluteFill style={{ opacity: fadeIn(t, s.from) }}>
      <div
        style={{
          position: 'absolute',
          left: P.tx,
          top: P.ty,
          width: 1440 * P.s,
          height: 900 * P.s,
          borderRadius: 14 * P.s,
          overflow: 'hidden',
          background: '#f1f5f9',
          boxShadow: '0 30px 90px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.08)',
        }}
      >
        {L.map((l) => (
          <Img key={l.src} src={staticFile(l.src)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: l.o }} />
        ))}
      </div>
      <Marks t={t} marks={s.marks} map={P.map} />
      {(s.bubbles ?? []).map((b, i) => (
        <BubbleView key={i} b={b} t={t} />
      ))}
      <Pointer t={t} pts={s.cursor} pt={P.pt} />
    </AbsoluteFill>
  );
};

const Headline: React.FC<{ t: number; heads?: Head[]; from: number }> = ({ t, heads, from }) => {
  if (!heads?.length) return null;
  const at = heads.map((h) => (h[0] === 0 ? from : h[0]));
  let i = 0;
  while (i + 1 < heads.length && t >= at[i + 1]) i++;
  const p = clamp01((t - at[i]) / 0.35);
  const h = heads[i];
  return (
    <div style={{ position: 'absolute', left: 1010, width: 800, top: 380, opacity: OUT(p), translate: `0px ${(1 - OUT(p)) * 18}px` }}>
      <div dir="rtl" style={{ fontFamily: SANS, fontWeight: 600, fontSize: 68, lineHeight: 1.2, color: C.white, textAlign: 'right' }}>
        {h[1]}
      </div>
      <div style={{ fontFamily: SANS, fontWeight: 400, fontSize: 34, lineHeight: 1.3, color: C.sky, textAlign: 'right', marginTop: 16 }}>{h[2]}</div>
      <div style={{ height: 4, width: 96, background: C.cyan, borderRadius: 4, marginTop: 26, marginLeft: 'auto' }} />
    </div>
  );
};

const NotifView: React.FC<{ n?: Notif; t: number }> = ({ n, t }) => {
  if (!n || t < n.from || t > n.to + 0.4) return null;
  const a = OUT(clamp01((t - n.from) / 0.4));
  const d = clamp01((t - n.to) / 0.35);
  return (
    <div
      style={{
        position: 'absolute',
        left: 8,
        right: 8,
        top: 10 + (a - 1) * 110 - d * 110,
        borderRadius: 20,
        background: 'rgba(250,251,253,0.97)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.28)',
        padding: '12px 14px',
        direction: 'rtl',
        fontFamily: SANS,
        zIndex: 5,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Img src={staticFile('brand/symbol-light.png')} style={{ width: 22, height: 27 }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>غسلة</span>
        <span style={{ fontSize: 12, color: '#64748b', marginInlineStart: 'auto' }}>الآن</span>
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 6 }}>{n.title}</div>
      <div style={{ fontSize: 13.5, lineHeight: 1.45, color: '#334155', marginTop: 2 }}>{n.body}</div>
    </div>
  );
};

const PhoneView: React.FC<{ s: Extract<Scene, { kind: 'phone' }>; t: number }> = ({ s, t }) => {
  const rel = t - s.from;
  const keys = (s.keys ?? [{ t: 0, cam: PHONE_FULL }]).map((k) => ({ ...k, t: k.t === 0 ? -1 : k.t - s.from }));
  const P = place(PHONE, camAt(rel, keys));
  const L = layers(t, s.from, s.img, s.swaps);
  const enterP = OUT(clamp01((t - (s.from - XF)) / 0.6));
  return (
    <AbsoluteFill style={{ opacity: fadeIn(t, s.from) }}>
      <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${P.tx}px, ${P.ty + (1 - enterP) * 40}px) scale(${P.s})` }}>
        <Phone src="" h={852} style={{ left: 0, top: 0 }}>
          {L.map((l) => (
            <Img key={l.src} src={staticFile(l.src)} style={{ position: 'absolute', left: 0, top: 0, width: '100%', objectFit: 'cover', objectPosition: 'top', opacity: l.o }} />
          ))}
          <NotifView n={s.notif} t={t} />
        </Phone>
      </div>
      <Marks t={t} marks={s.marks} map={P.map} />
      <Taps t={t} taps={s.taps} pt={P.pt} />
      <Headline t={t} heads={s.heads} from={s.from} />
    </AbsoluteFill>
  );
};

/** The message the "WhatsApp: ready" button opens, and the receipt sent with the next tap (the shop's real texts). */
const BubbleView: React.FC<{ b: Bubble; t: number }> = ({ b, t }) => {
  if (t < b.from || t > b.to + 0.35) return null;
  const a = OUT(clamp01((t - b.from) / 0.45));
  const d = clamp01((t - b.to) / 0.3);
  const card: React.CSSProperties = {
    position: 'absolute',
    right: 120,
    top: b.kind === 'message' ? 450 : 470,
    width: 620,
    borderRadius: 26,
    background: '#F7F8FA',
    boxShadow: '0 30px 80px rgba(0,0,0,0.45)',
    padding: 26,
    direction: 'rtl',
    fontFamily: SANS,
    opacity: a * (1 - d),
    translate: `0px ${(1 - a) * 40}px`,
    scale: 0.96 + 0.04 * a,
  };
  const head = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
      <div style={{ width: 46, height: 46, borderRadius: 99, background: '#25D366', display: 'grid', placeItems: 'center', color: '#fff', fontSize: 22, fontWeight: 700 }}>✓</div>
      <div>
        <div style={{ fontSize: 22, fontWeight: 600, color: '#0f172a' }}>واتساب · محمد السيد</div>
        <div style={{ fontSize: 17, color: '#64748b' }}>من رقم مغسلتك</div>
      </div>
    </div>
  );
  if (b.kind === 'message') {
    return (
      <div style={card}>
        {head}
        <div style={{ background: '#DCF8C6', borderRadius: 18, borderTopRightRadius: 4, padding: '16px 20px', fontSize: 25, lineHeight: 1.55, color: '#0f172a' }}>
          عزيزنا محمد السيد، طلبك رقم 1722 لدى Pearl Fresh Laundry جاهز للاستلام. المبلغ المستحق: <span dir="ltr">0.000</span> د.ب. شكرًا لك!
        </div>
        <div style={{ fontSize: 17, color: '#64748b', marginTop: 12 }}>رسالة جاهزة، تُرسل بضغطة</div>
      </div>
    );
  }
  return (
    <div style={card}>
      {head}
      <div style={{ display: 'flex', gap: 18, alignItems: 'center', background: '#DCF8C6', borderRadius: 18, borderTopRightRadius: 4, padding: 16 }}>
        <div style={{ width: 118, height: 160, borderRadius: 8, overflow: 'hidden', background: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
          <Img src={staticFile('demo/print-receipt.jpg')} style={{ width: '100%' }} />
        </div>
        <div>
          <div style={{ fontSize: 26, fontWeight: 700, color: '#0f172a' }}>إيصال الطلب #1722</div>
          <div style={{ fontSize: 19, color: '#475569', marginTop: 6 }}>رابط الإيصال · PDF</div>
        </div>
      </div>
    </div>
  );
};

/** A sheet of paper on the stage. */
const Paper: React.FC<{ src: string; x: number; y: number; wd: number; rot?: number; o?: number; dy?: number; crop?: number }> = ({ src, x, y, wd, rot = 0, o = 1, dy = 0, crop }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y + dy,
      width: wd,
      height: crop,
      overflow: 'hidden',
      rotate: `${rot}deg`,
      opacity: o,
      background: '#fff',
      boxShadow: '0 30px 70px rgba(0,0,0,0.5)',
      borderRadius: 4,
    }}
  >
    <Img src={staticFile(src)} style={{ width: '100%', display: 'block' }} />
  </div>
);

const ReceiptView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const r = 'receipt';
  const keys: Key[] = [
    { t: -1, cam: { x: 960, y: 540, z: 1 } },
    { t: w(r, 'رمز') - 0.3, cam: { x: 1262, y: 840, z: 1.75 }, d: 0.8 },
    { t: w(r, 'ولكل') - 0.2, cam: { x: 960, y: 540, z: 1 }, d: 0.8 },
    { t: w(r, 'فتعرف') - 0.2, cam: { x: 712, y: 250, z: 1.9 }, d: 0.9 },
  ];
  const cam = camAt(t, keys);
  const a = OUT(clamp01((t - (s.from - XF)) / 0.6));
  const tagsIn = OUT(clamp01((t - w(r, 'ولكل')) / 0.6));
  return (
    <AbsoluteFill style={{ opacity: fadeIn(t, s.from) }}>
      <div style={{ position: 'absolute', inset: 0, transformOrigin: '0 0', transform: `translate(${960 - cam.x * cam.z}px, ${540 - cam.y * cam.z}px) scale(${cam.z})` }}>
        <Paper src="demo/print-receipt.jpg" x={1060} y={50} wd={400} rot={-1.2} dy={(1 - a) * 80} o={a} />
        <Paper src="demo/print-tags.jpg" x={520} y={120} wd={384} rot={1} dy={(1 - tagsIn) * 120} o={tagsIn} crop={784} />
      </div>
    </AbsoluteFill>
  );
};

const DocsView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const a = OUT(clamp01((t - (s.from - XF)) / 0.6));
  const b = OUT(clamp01((t - w('accounts', 'وفواتير')) / 0.6));
  const z = 1 + 0.04 * clamp01((t - s.from) / (s.to - s.from));
  return (
    <AbsoluteFill style={{ opacity: fadeIn(t, s.from) }}>
      <div style={{ position: 'absolute', inset: 0, scale: z }}>
        <Paper src="demo/doc-statement.jpg" x={330 + (1 - b) * 320} y={128} wd={630} rot={-1} dy={(1 - a) * 80} o={a} />
        <Paper src="demo/doc-invoice.jpg" x={990} y={138} wd={630} rot={1.2} dy={(1 - b) * 120} o={b} />
      </div>
      <Label x={330 + (1 - b) * 320 + 315} y={70} ar="كشف حساب" en="Statement" o={a} />
      <Label x={1305} y={70} ar="فاتورة ضريبية" en="Tax invoice" o={b} />
    </AbsoluteFill>
  );
};

const Label: React.FC<{ x: number; y: number; ar: string; en: string; o: number }> = ({ x, y, ar, en, o }) => (
  <div style={{ position: 'absolute', left: x - 200, width: 400, top: y, textAlign: 'center', opacity: o, fontFamily: SANS }}>
    <span style={{ background: 'rgba(6,18,43,0.85)', color: C.white, padding: '8px 18px', borderRadius: 999, fontSize: 24 }}>
      <span dir="rtl">{ar}</span>
      <span style={{ color: C.sky, marginInlineStart: 12 }}>{en}</span>
    </span>
  </div>
);

const Window: React.FC<{ src: string; x: number; y: number; wd: number; o?: number; dy?: number; glow?: number }> = ({ src, x, y, wd, o = 1, dy = 0, glow = 0 }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y + dy,
      width: wd,
      height: wd * 0.625,
      borderRadius: 12,
      overflow: 'hidden',
      opacity: o,
      boxShadow: `0 30px 80px rgba(0,0,0,0.55), 0 0 0 ${2 + glow * 3}px rgba(62,200,240,${0.15 + glow * 0.6})`,
    }}
  >
    <Img src={staticFile(src)} style={{ width: '100%', height: '100%' }} />
  </div>
);

const SmallPhone: React.FC<{ src: string; x: number; y: number; h: number; o?: number; dy?: number }> = ({ src, x, y, h, o = 1, dy = 0 }) => (
  <div style={{ position: 'absolute', left: x, top: y + dy, opacity: o }}>
    <Phone src={staticFile(src)} h={h} style={{ left: 0, top: 0 }} />
  </div>
);

const TitleView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const a = OUT(clamp01((t - 0.2) / 0.9));
  const b = OUT(clamp01((t - 1.0) / 0.8));
  const out = clamp01((t - (s.to - 0.4)) / 0.4);
  return (
    <AbsoluteFill style={{ opacity: 1 - out }}>
      <Img src={staticFile('brand/lockup-dark.png')} style={{ position: 'absolute', left: 960 - 155, top: 150 + (1 - a) * 30, width: 310, opacity: a }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 600, textAlign: 'center', opacity: b, fontFamily: SANS }}>
        <div dir="rtl" style={{ fontSize: 64, fontWeight: 600, color: C.white }}>
          مغسلتك كلها في نظام واحد
        </div>
        <div style={{ fontSize: 34, color: C.sky, marginTop: 14 }}>Your whole laundry in one system</div>
      </div>
    </AbsoluteFill>
  );
};

/** "From the counter… to your customer's phone": the counter and the app, then into the dashboard. */
const SplitView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const i = 'intro';
  const desk = OUT(clamp01((t - w(i, 'الكاونتر')) / 0.6));
  const phone = OUT(clamp01((t - w(i, 'جوال')) / 0.6));
  const toDash = clamp01((t - w(i, 'دعني')) / 0.4);
  const go = ease(clamp01((t - (s.to - 1.3)) / 1.3));
  // the desk window grows into the dashboard scene's frame (240, 75, 1440×900)
  const x = 150 + (240 - 150) * go;
  const y = 250 + (75 - 250) * go;
  const wd = 960 + (1440 - 960) * go;
  const glowDesk = desk * (1 - phone) * (1 - go);
  const glowPhone = phone * (1 - toDash);
  return (
    <AbsoluteFill style={{ opacity: fadeIn(t, s.from) }}>
      <div style={{ position: 'absolute', left: 1350 + go * 500, top: 150 + (1 - phone) * 60, opacity: phone * (1 - go), borderRadius: 60, boxShadow: `0 0 0 ${4 * glowPhone}px rgba(62,200,240,${0.8 * glowPhone}), 0 0 ${40 * glowPhone}px rgba(62,200,240,${0.6 * glowPhone})` }}>
        <Phone src={staticFile('demo/app-06-home-ready.jpg')} h={760} style={{ position: 'relative', left: 0, top: 0 }} />
      </div>
      <Window src="demo/pos-3-pick7.jpg" x={x} y={y} wd={wd} o={desk} dy={(1 - desk) * 60} glow={glowDesk} />
      {toDash > 0 ? <Window src="demo/dash.jpg" x={x} y={y} wd={wd} o={desk * toDash} glow={0} /> : null}
    </AbsoluteFill>
  );
};

const LangsView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const l = 'language';
  const ar = OUT(clamp01((t - (s.from - XF)) / 0.6));
  const en = OUT(clamp01((t - w(l, 'والإنجليزية')) / 0.6));
  const you = clamp01((t - w(l, 'لك')) / 0.3) * (1 - clamp01((t - w(l, 'ولموظفيك') - 0.6) / 0.3));
  const cust = clamp01((t - w(l, 'ولعملائك')) / 0.3);
  return (
    <AbsoluteFill style={{ opacity: fadeIn(t, s.from) }}>
      <Window src="demo/dash.jpg" x={1000} y={170} wd={800} o={ar} dy={(1 - ar) * 50} glow={you} />
      <SmallPhone src="shots/app-ar-02-home.jpg" x={1560} y={430} h={500} o={ar} dy={(1 - ar) * 70} />
      <Window src="shots/d-dashboard.jpg" x={120} y={170} wd={800} o={en} dy={(1 - en) * 50} glow={you} />
      <SmallPhone src="shots/app-en-02-home.jpg" x={680} y={430} h={500} o={en} dy={(1 - en) * 70} />
      <div style={{ position: 'absolute', left: 1000, width: 800, top: 96, textAlign: 'center', fontFamily: SANS, fontSize: 40, fontWeight: 600, color: C.white, opacity: ar }}>العربية</div>
      <div style={{ position: 'absolute', left: 120, width: 800, top: 96, textAlign: 'center', fontFamily: SANS, fontSize: 40, fontWeight: 600, color: C.white, opacity: en }}>English</div>
      {cust > 0 ? (
        <>
          <div style={{ position: 'absolute', left: 1560 - 10, top: 420, width: 268, height: 520, borderRadius: 46, border: `4px solid ${C.cyan}`, opacity: cust, boxShadow: '0 0 26px rgba(62,200,240,0.55)' }} />
          <div style={{ position: 'absolute', left: 680 - 10, top: 420, width: 268, height: 520, borderRadius: 46, border: `4px solid ${C.cyan}`, opacity: cust, boxShadow: '0 0 26px rgba(62,200,240,0.55)' }} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

const EndView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const c = 'cta';
  const a = OUT(clamp01((t - (s.from - XF)) / 0.8));
  const b = OUT(clamp01((t - w(c, 'تواصل')) / 0.7));
  const out = clamp01((t - (T.total - 0.9)) / 0.9);
  return (
    <AbsoluteFill style={{ opacity: fadeIn(t, s.from) * (1 - out) }}>
      <Img src={staticFile('brand/lockup-dark.png')} style={{ position: 'absolute', left: 960 - 120, top: 110 + (1 - a) * 30, width: 240, opacity: a }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 455, textAlign: 'center', fontFamily: SANS, opacity: a }}>
        <div dir="rtl" style={{ fontSize: 70, fontWeight: 600, color: C.white }}>
          مغسلتك كلها في نظام واحد
        </div>
        <div style={{ fontSize: 36, color: C.sky, marginTop: 12 }}>Your whole laundry in one system</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 700, display: 'flex', justifyContent: 'center', opacity: b, translate: `0px ${(1 - b) * 24}px` }}>
        <div style={{ background: C.blue, borderRadius: 999, padding: '22px 46px', fontFamily: SANS, textAlign: 'center', boxShadow: '0 20px 60px rgba(47,128,255,0.45)' }}>
          <div dir="rtl" style={{ fontSize: 44, fontWeight: 600, color: '#fff' }}>
            تواصل معنا، ونجهّز لك حساب مغسلتك
          </div>
          <div style={{ fontSize: 26, color: 'rgba(255,255,255,0.85)', marginTop: 6 }}>Get in touch, and we’ll set up your laundry’s account</div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 900, textAlign: 'center', fontFamily: SANS, fontSize: 44, fontWeight: 600, letterSpacing: '0.04em', color: C.white, opacity: b }}>
        ghassla.com
      </div>
    </AbsoluteFill>
  );
};

const Chapter: React.FC<{ t: number }> = ({ t }) => {
  const ids = Object.keys(CHAPTERS);
  let cur: string | null = null;
  let since = 0;
  for (const s of T.sections) {
    const start = s.at - 0.25 - XF;
    if (t >= start && CHAPTERS[s.id]) {
      cur = s.id;
      since = start;
    } else if (t >= start) cur = null;
  }
  if (!cur || t > T.sections.find((x) => x.id === 'cta')!.at - 0.25) return null;
  const p = OUT(clamp01((t - since) / 0.45));
  const [ar, en] = CHAPTERS[cur];
  const n = String(ids.indexOf(cur) + 1).padStart(2, '0');
  return (
    <div
      style={{
        position: 'absolute',
        left: 34,
        top: 22,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '10px 20px 10px 14px',
        borderRadius: 999,
        background: 'rgba(6,18,43,0.86)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        fontFamily: SANS,
        opacity: p,
        translate: `${(1 - p) * -24}px 0px`,
      }}
    >
      <span style={{ fontSize: 20, fontWeight: 700, color: C.ink, background: C.cyan, borderRadius: 999, padding: '3px 10px' }}>{n}</span>
      <span dir="rtl" style={{ fontSize: 26, fontWeight: 600, color: C.white }}>
        {ar}
      </span>
      <span style={{ fontSize: 22, color: C.sky }}>{en}</span>
    </div>
  );
};

const Subtitles: React.FC<{ t: number }> = ({ t }) => {
  const c = T.cues.find((x) => x.section !== 'cta' && t >= x.from && t < x.to);
  if (!c) return null;
  const o = clamp01((t - c.from) / 0.12) * (1 - clamp01((t - (c.to - 0.12)) / 0.12));
  return (
    <div style={{ position: 'absolute', left: 160, right: 160, bottom: 34, display: 'flex', justifyContent: 'center', opacity: o }}>
      <div
        style={{
          maxWidth: 1460,
          background: 'rgba(6,18,43,0.86)',
          borderRadius: 14,
          padding: '12px 26px 14px',
          fontFamily: SANS,
          fontSize: 38,
          fontWeight: 500,
          lineHeight: 1.32,
          color: '#fff',
          textAlign: 'center',
          boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
        }}
      >
        {c.en}
      </div>
    </div>
  );
};

const SceneView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  switch (s.kind) {
    case 'title':
      return <TitleView s={s} t={t} />;
    case 'split':
      return <SplitView s={s} t={t} />;
    case 'desk':
      return <DeskView s={s} t={t} />;
    case 'phone':
      return <PhoneView s={s} t={t} />;
    case 'receipt':
      return <ReceiptView s={s} t={t} />;
    case 'docs':
      return <DocsView s={s} t={t} />;
    case 'langs':
      return <LangsView s={s} t={t} />;
    case 'end':
      return <EndView s={s} t={t} />;
  }
};

export const DemoFilm: React.FC<{ audio?: boolean }> = ({ audio = true }) => {
  const frame = useCurrentFrame();
  const t = frame / DEMO_FPS;
  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <NavyBg glow={0.7} />
      {SCENES.map((s, i) => (t >= s.from - XF && t < s.to + (i === SCENES.length - 1 ? 1 : 0) ? <SceneView key={i} s={s} t={t} /> : null))}
      <Chapter t={t} />
      <Subtitles t={t} />
      <Grain opacity={0.04} />
      {audio ? <Audio src={staticFile('demo/audio/demo-ar.wav')} /> : null}
    </AbsoluteFill>
  );
};

/** For checks: the scenes' start times. */
export const DEMO_SCENES = SCENES.map((s) => ({ kind: s.kind, from: s.from, to: s.to }));
