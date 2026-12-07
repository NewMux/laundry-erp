import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, random, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { Grain, type Rect, Vignette, mirrorRect } from '../components/kit';
import { STR } from '../i18n';
import { Cta, Logo } from '../scenes/Brand';
import { Chat, Packages, Statement } from '../scenes/Product';
import { Calls, Counter, Machines, Missing, Notebook } from '../scenes/Problem';
import { C, DISPLAY_AR, OUT, SANS, SERIF, tween, useLayout } from '../theme';
import { type Lang, SceneContext, TIMELINES, type Timeline, TimelineContext, useScene } from '../timeline';

/**
 * The fast cut: no narration and no sound effects, just picture and on-screen words, cut on a
 * 120 BPM grid (a beat is 15 frames) so it sits under any track added on the platform.
 */
type T2 = { en: string; ar: string };
type Visual =
  | {
      k: 'scene';
      id: 'machines' | 'counter' | 'missing' | 'calls' | 'notebook' | 'logo' | 'chat' | 'packages' | 'statement' | 'cta';
      marks?: Record<string, number>;
      /** Start this many frames into the scene's own animation. */
      seek?: number;
      /** How long the scene thinks it lasts, when that differs from the shot. */
      span?: number;
    }
  | { k: 'card'; bg: 'black' | 'navy' | 'white' }
  | { k: 'img'; src: string; w: number; h: number; from: Rect; to?: Rect; mirror?: boolean; raw?: boolean }
  | { k: 'strip'; src: string; w: number; h: number }
  | { k: 'stamp'; src: string; from: Rect }
  | { k: 'currency'; i: number };
type Shot = {
  d: number;
  v: Visual;
  text?: T2;
  em?: boolean;
  at?: 'center' | 'low' | 'high';
  fx?: ('flash' | 'invert' | 'glitch')[];
  bw?: boolean;
  /** Darken the picture under the words, for light pictures. */
  dim?: number;
  /** Scale the words and keep them on one line. */
  fit?: number;
};

const DESK = { w: 2880, h: 1800 };
const APP = { w: 1179, h: 2556 };
const SAAS_PHONE = { w: 1170, h: 2532 };
/** A 9:16 window `h` tall into a desktop still, from x. */
const tall = (x: number, y: number, h: number): Rect => ({ x, y, w: Math.round((h * 9) / 16), h });

const t = (en: string, ar: string): T2 => ({ en, ar });

export const SHOTS: Shot[] = [
  // ── The problem, black and white ──
  { d: 15, v: { k: 'scene', id: 'machines' }, text: t('Your laundry.', 'مغسلتك.'), bw: true, fx: ['flash'] },
  { d: 15, v: { k: 'scene', id: 'counter', seek: 14, marks: { counterHit: 999 } }, text: t('Paper tickets.', 'تذاكر ورقية.'), bw: true, dim: 0.55 },
  { d: 15, v: { k: 'scene', id: 'counter', seek: 40, marks: { counterHit: 42 } }, text: t('Paper tickets.', 'تذاكر ورقية.'), bw: true, dim: 0.55, fx: ['invert'] },
  { d: 30, v: { k: 'scene', id: 'missing', marks: { missingHit: 10 } }, text: t('Lost shirts.', 'قمصان ضائعة.'), bw: true },
  { d: 30, v: { k: 'scene', id: 'calls', marks: { buzz1: 2, buzz2: 10, buzz3: 18 } }, text: t('Missed calls.', 'مكالمات فائتة.'), bw: true },
  { d: 30, v: { k: 'scene', id: 'notebook', marks: { owedShow: 8, owedCircle: 12 } }, text: t('Unpaid debts.', 'ديون بلا تحصيل.'), bw: true, dim: 0.5 },
  { d: 15, v: { k: 'card', bg: 'black' }, text: t('Enough.', 'كفى.'), em: true, fx: ['glitch', 'invert'] },
  // ── The turn ──
  { d: 15, v: { k: 'card', bg: 'navy' }, text: t('Meet', 'تعرّف على'), fx: ['flash'] },
  { d: 45, v: { k: 'scene', id: 'logo' } },
  // ── The counter: seven pieces by picture ──
  { d: 8, v: { k: 'img', src: 'p-03-pick1.jpg', ...DESK, from: tall(520, 380, 1000), to: tall(540, 400, 920), mirror: true }, text: t('Tap.', 'اضغط.'), at: 'low', fx: ['flash'] },
  { d: 7, v: { k: 'img', src: 'p-05-pick3.jpg', ...DESK, from: tall(520, 380, 1000), to: tall(540, 400, 920), mirror: true }, text: t('Tap. Tap.', 'اضغط. اضغط.'), at: 'low' },
  { d: 8, v: { k: 'img', src: 'p-07-pick5.jpg', ...DESK, from: tall(760, 380, 1000), to: tall(780, 400, 920), mirror: true }, text: t('Tap. Tap. Tap.', 'اضغط. اضغط. اضغط.'), at: 'low', fit: 0.86 },
  { d: 7, v: { k: 'img', src: 'p-08-pick6.jpg', ...DESK, from: tall(1180, 380, 1000), to: tall(1200, 400, 920), mirror: true }, text: t('Tap. Tap. Tap.', 'اضغط. اضغط. اضغط.'), at: 'low', fit: 0.86 },
  { d: 15, v: { k: 'img', src: 'p-09-pick7.jpg', ...DESK, from: tall(2000, 100, 1560), to: tall(2020, 120, 1440), mirror: true }, text: t('7 pieces.', '7 قطع.'), at: 'low', fx: ['flash'] },
  { d: 30, v: { k: 'strip', src: 'print-tags.jpg', w: 1208, h: 4232 }, text: t('7 barcodes.', '7 ملصقات باركود.'), at: 'low' },
  // ── The scanner ──
  { d: 8, v: { k: 'img', src: 'm-scan-1.jpg', ...SAAS_PHONE, from: { x: 0, y: 380, w: 1170, h: 2080 } }, text: t('Scan.', 'امسح.'), at: 'high', fx: ['flash'] },
  { d: 7, v: { k: 'img', src: 'm-scan-2.jpg', ...SAAS_PHONE, from: { x: 0, y: 380, w: 1170, h: 2080 } }, text: t('Scan.', 'امسح.'), at: 'high' },
  { d: 15, v: { k: 'img', src: 'm-scan-3.jpg', ...SAAS_PHONE, from: { x: 0, y: 380, w: 1170, h: 2080 }, to: { x: 80, y: 600, w: 1010, h: 1796 } }, text: t('Ready.', 'جاهز.'), at: 'high', em: true, fx: ['flash'] },
  { d: 30, v: { k: 'img', src: 'd-board.jpg', ...DESK, from: tall(470, 140, 1640), to: tall(1950, 140, 1640), mirror: true }, text: t('Nothing gets lost.', 'لا شيء يضيع.'), at: 'low' },
  // ── The message and the app ──
  { d: 30, v: { k: 'scene', id: 'chat', marks: { chatIn: 2, chatHlFrom: 12, chatHlTo: 20 } }, text: t('Your order is ready.', 'طلبك جاهز.'), at: 'low', fx: ['flash'] },
  { d: 8, v: { k: 'img', src: 'app-live-02-placed.jpg', ...APP, from: { x: 0, y: 0, w: 1179, h: 2096 } }, text: t('Live tracking.', 'تتبّع مباشر.'), at: 'low' },
  { d: 7, v: { k: 'img', src: 'app-live-03-track-02.jpg', ...APP, from: { x: 0, y: 0, w: 1179, h: 2096 } }, text: t('Live tracking.', 'تتبّع مباشر.'), at: 'low' },
  { d: 8, v: { k: 'img', src: 'app-live-03-track-04.jpg', ...APP, from: { x: 0, y: 0, w: 1179, h: 2096 } }, text: t('Live tracking.', 'تتبّع مباشر.'), at: 'low' },
  { d: 7, v: { k: 'img', src: 'app-live-03-track-06.jpg', ...APP, from: { x: 0, y: 0, w: 1179, h: 2096 } }, text: t('Live tracking.', 'تتبّع مباشر.'), at: 'low' },
  // ── The money ──
  { d: 15, v: { k: 'img', src: 'app-en-05-wallet.jpg', ...APP, from: { x: 0, y: 0, w: 1179, h: 2096 }, to: { x: 60, y: 40, w: 1059, h: 1883 } }, text: t('Prepaid.', 'رصيد مسبق.'), at: 'low', fx: ['flash'] },
  { d: 15, v: { k: 'scene', id: 'packages', span: 24 }, text: t('Packages.', 'باقات.'), at: 'low' },
  { d: 15, v: { k: 'scene', id: 'statement', seek: 8, span: 30 }, text: t('Statements.', 'كشوف حساب.'), at: 'low' },
  { d: 30, v: { k: 'img', src: 'd-dashboard.jpg', ...DESK, from: tall(504, 380, 1420), to: tall(560, 420, 1240), mirror: true }, text: t('Every dinar.', 'كل دينار.'), at: 'low', em: true, fx: ['flash'] },
  { d: 30, v: { k: 'stamp', src: 'd-cash-counted.jpg', from: tall(800, 200, 1600) }, text: t('Closed every night.', 'إقفال كل ليلة.'), at: 'low' },
  { d: 15, v: { k: 'img', src: 'd-report-vat.jpg', ...DESK, from: tall(1450, 200, 1600), to: tall(1500, 240, 1480), mirror: true }, text: t('VAT ready.', 'الضريبة جاهزة.'), at: 'low' },
  // ── Arabic and English, six currencies ──
  { d: 8, v: { k: 'img', src: 'a-pos.jpg', ...DESK, from: tall(820, 160, 1560), raw: true }, text: t('العربية', 'العربية'), at: 'low', fx: ['flash'] },
  { d: 7, v: { k: 'img', src: 'p-09-pick7.jpg', ...DESK, from: tall(520, 160, 1560), raw: true }, text: t('English', 'English'), at: 'low' },
  { d: 8, v: { k: 'img', src: 'app-ar-02-home.jpg', ...APP, from: { x: 0, y: 0, w: 1179, h: 2096 }, raw: true }, text: t('العربية', 'العربية'), at: 'low' },
  { d: 7, v: { k: 'img', src: 'app-en-02-home.jpg', ...APP, from: { x: 0, y: 0, w: 1179, h: 2096 }, raw: true }, text: t('English', 'English'), at: 'low' },
  ...[0, 1, 2, 3, 4, 5].map((i): Shot => ({ d: i % 2 ? 7 : 8, v: { k: 'currency', i }, fx: i === 0 ? ['flash'] : undefined })),
  { d: 30, v: { k: 'card', bg: 'navy' }, text: t('One system.', 'نظام واحد.'), em: true, fx: ['flash'] },
  // ── The end card ──
  { d: 75, v: { k: 'scene', id: 'cta', marks: { ctaHead: 4, ctaPill: 16 } } },
];

export const CUT_FRAMES = SHOTS.reduce((n, s) => n + s.d, 0);

const CURRENCIES = [
  ['BHD', 'د.ب', 0],
  ['SAR', 'ر.س', 1],
  ['AED', 'د.إ', 2],
  ['KWD', 'د.ك', 3],
  ['QAR', 'ر.ق', 4],
  ['OMR', 'ر.ع', 5],
] as const;

/** Lets the narrated cut's scenes play inside a shot: a timeline whose marks sit at the given frames. */
export function asScene(base: Timeline, from: number, d: number, id: string, marks: Record<string, number> = {}, span = d): { tl: Timeline; scene: { id: string; start: number; end: number } } {
  const start = from / 30;
  const m: Timeline['marks'] = { ...base.marks };
  for (const [k, f] of Object.entries(marks)) m[k] = { i: 0, start: (from + f) / 30, end: (from + f + 6) / 30 };
  return { tl: { ...base, marks: m }, scene: { id, start, end: (from + span) / 30 } };
}

const SCENES: Record<string, React.FC> = { machines: Machines, counter: Counter, missing: Missing, calls: Calls, notebook: Notebook, logo: Logo, chat: Chat, packages: Packages, statement: Statement, cta: Cta };

const Words: React.FC<{ text: string; em?: boolean; at?: Shot['at']; ar: boolean; fit?: number }> = ({ text, em, at = 'center', ar, fit }) => {
  const frame = useCurrentFrame();
  const { u, portrait, height, width } = useLayout();
  const big = at === 'center';
  const size = (portrait ? (big ? 150 : 104) : big ? 130 : 88) * u * (em ? 1.15 : 1) * (fit ?? 1);
  const p = tween(frame, 0, 4, 0, 1, OUT);
  const y = at === 'center' ? 0.5 : at === 'low' ? (portrait ? 0.8 : 0.82) : portrait ? 0.17 : 0.16;
  const latin = /^[A-Za-z0-9 .,']+$/.test(text);
  const arabic = ar && !latin;
  const font = em ? (arabic ? DISPLAY_AR : SERIF) : SANS;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {at !== 'center' ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: height * y - size * 1.6,
            height: size * 3.2,
            background: 'linear-gradient(180deg, rgba(3,8,20,0) 0%, rgba(3,8,20,0.72) 35%, rgba(3,8,20,0.72) 65%, rgba(3,8,20,0) 100%)',
          }}
        />
      ) : null}
      <div
        style={{
          position: 'absolute',
          left: width * 0.06,
          right: width * 0.06,
          top: height * y,
          translate: `0 -50%`,
          textAlign: 'center',
          direction: arabic ? 'rtl' : 'ltr',
          fontFamily: font,
          fontStyle: em && !arabic ? 'italic' : 'normal',
          fontWeight: em ? (arabic ? 700 : 400) : 700,
          fontSize: size,
          lineHeight: arabic ? 1.3 : 1.02,
          letterSpacing: em || arabic ? 0 : '-0.035em',
          color: C.white,
          scale: interpolate(p, [0, 1], [1.18, 1]),
          opacity: p,
          textShadow: `0 ${4 * u}px ${30 * u}px rgba(0,0,0,0.7), 0 0 ${2 * u}px rgba(0,0,0,0.6)`,
          textWrap: 'balance',
          whiteSpace: fit ? 'nowrap' : undefined,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

const Fill: React.FC<{ v: Extract<Visual, { k: 'img' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const { width, height } = useLayout();
  const { ar, shot } = useScene();
  const flip = ar && v.mirror;
  const from = flip ? mirrorRect(v.from, v.w) : v.from;
  const to = v.to ? (flip ? mirrorRect(v.to, v.w) : v.to) : from;
  const p = tween(frame, 0, d, 0, 1, (x) => x);
  const r = { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, w: from.w + (to.w - from.w) * p, h: from.h + (to.h - from.h) * p };
  // cover the frame with the rect, keeping the image's aspect
  const s = Math.max(width / r.w, height / r.h);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return (
    <AbsoluteFill style={{ background: '#fff', overflow: 'hidden' }}>
      <Img src={shot(v.src, v.raw)} style={{ position: 'absolute', width: v.w * s, height: v.h * s, left: width / 2 - cx * s, top: height / 2 - cy * s }} />
    </AbsoluteFill>
  );
};

const Strip: React.FC<{ v: Extract<Visual, { k: 'strip' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const { width, height, portrait } = useLayout();
  const { shot } = useScene();
  const w = portrait ? width : width * 0.42;
  const s = w / v.w;
  const total = v.h * s;
  const y = interpolate(frame, [0, d], [0, -(total - height * 0.9)], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <Img src={shot(v.src)} style={{ position: 'absolute', left: (width - w) / 2, top: y, width: w, height: total }} />
    </AbsoluteFill>
  );
};

const Stamp: React.FC<{ v: Extract<Visual, { k: 'stamp' }>; d: number }> = ({ v, d }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { u, portrait } = useLayout();
  const { ar, tl } = useScene();
  const at = 8;
  const k = spring({ frame: frame - at, fps, config: { damping: 11, stiffness: 220, mass: 0.6 } });
  return (
    <AbsoluteFill>
      <Fill v={{ k: 'img', src: v.src, ...DESK, from: v.from, to: { ...v.from, x: v.from.x + 30, y: v.from.y + 40, w: v.from.w * 0.92, h: v.from.h * 0.92 }, mirror: true }} d={d} />
      {frame >= at ? (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              rotate: '-9deg',
              scale: interpolate(k, [0, 1], [2.6, 1]),
              opacity: Math.min(1, k * 2),
              padding: `${22 * u}px ${48 * u}px`,
              border: `${12 * u}px solid ${C.green}`,
              borderRadius: 26 * u,
              color: C.green,
              background: 'rgba(255,255,255,0.9)',
              fontFamily: SANS,
              fontWeight: 700,
              fontSize: (portrait ? (ar ? 92 : 104) : 100) * u,
              letterSpacing: ar ? 0 : '0.05em',
              direction: ar ? 'rtl' : 'ltr',
              whiteSpace: 'nowrap',
              boxShadow: `0 ${18 * u}px ${60 * u}px rgba(0,0,0,0.4)`,
            }}
          >
            {STR[tl.lang].stamp}
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

const Currency: React.FC<{ i: number }> = ({ i }) => {
  const frame = useCurrentFrame();
  const { u, portrait } = useLayout();
  const { tl } = useScene();
  const [code, sym, k] = CURRENCIES[i];
  const country = STR[tl.lang].countries[k];
  const p = tween(frame, 0, 4, 0, 1, OUT);
  return (
    <AbsoluteFill style={{ background: i % 2 ? C.navy : C.blue, alignItems: 'center', justifyContent: 'center', fontFamily: SANS, color: C.white }}>
      <div style={{ fontSize: (portrait ? 300 : 260) * u, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1, scale: interpolate(p, [0, 1], [1.25, 1]) }}>{code}</div>
      <div style={{ display: 'flex', gap: 28 * u, alignItems: 'baseline', marginTop: 24 * u, fontSize: (portrait ? 70 : 60) * u }}>
        <span style={{ color: i % 2 ? C.cyan : C.ink, direction: 'rtl' }}>{sym}</span>
        <span style={{ opacity: 0.85 }}>{country}</span>
      </div>
    </AbsoluteFill>
  );
};

const Card: React.FC<{ bg: 'black' | 'navy' | 'white' }> = ({ bg }) => {
  const frame = useCurrentFrame();
  const { width, height } = useLayout();
  const glow = `radial-gradient(circle at ${50 + 8 * Math.sin(frame / 5)}% 45%, ${C.blue}55 0%, transparent 55%)`;
  return (
    <AbsoluteFill style={{ background: bg === 'black' ? '#050505' : bg === 'white' ? '#fff' : `linear-gradient(160deg, ${C.navy}, ${C.ink})` }}>
      {bg === 'navy' ? <AbsoluteFill style={{ background: glow }} /> : null}
      <div style={{ display: 'none' }}>{width + height}</div>
    </AbsoluteFill>
  );
};

/** One shot: its picture, the cut's punch-in, and its effects. */
const ShotView: React.FC<{ shot: Shot; from: number }> = ({ shot, from }) => {
  const frame = useCurrentFrame();
  const base = React.useContext(TimelineContext);
  const ar = base.lang === 'ar';
  const v = shot.v;
  const punch = tween(frame, 0, 5, 1.1, 1, OUT);
  const shake = frame < 4 ? `${(random(`k${from}${frame}`) - 0.5) * 18}px ${(random(`j${from}${frame}`) - 0.5) * 18}px` : '0px 0px';
  const invert = shot.fx?.includes('invert') && frame < 2;
  const glitch = shot.fx?.includes('glitch') && frame < 5;
  const flash = shot.fx?.includes('flash') ? tween(frame, 0, 4, 0.85, 0) : 0;
  const { tl, scene } = asScene(base, from, shot.d, v.k === 'scene' ? v.id : `shot-${from}`, v.k === 'scene' ? v.marks : undefined, v.k === 'scene' ? v.span : undefined);
  let picture: React.ReactNode = null;
  if (v.k === 'scene') {
    const View = SCENES[v.id];
    picture = v.seek ? (
      <Sequence from={-v.seek} layout="none">
        <View />
      </Sequence>
    ) : (
      <View />
    );
  } else if (v.k === 'card') picture = <Card bg={v.bg} />;
  else if (v.k === 'img') picture = <Fill v={v} d={shot.d} />;
  else if (v.k === 'strip') picture = <Strip v={v} d={shot.d} />;
  else if (v.k === 'stamp') picture = <Stamp v={v} d={shot.d} />;
  else if (v.k === 'currency') picture = <Currency i={v.i} />;
  const text = shot.text ? (ar ? shot.text.ar : shot.text.en) : null;
  return (
    <TimelineContext.Provider value={tl}>
      <SceneContext.Provider value={scene}>
        <AbsoluteFill style={{ scale: punch, translate: shake, filter: [shot.bw ? 'grayscale(1) contrast(1.2)' : '', invert ? 'invert(1)' : ''].join(' ').trim() || undefined, overflow: 'hidden' }}>
          {shot.dim ? <AbsoluteFill style={{ filter: `brightness(${shot.dim})` }}>{picture}</AbsoluteFill> : picture}
          {text ? <Words text={text} em={shot.em} at={shot.at ?? 'center'} ar={ar} fit={shot.fit} /> : null}
          {glitch ? (
            <AbsoluteFill style={{ mixBlendMode: 'difference' }}>
              {Array.from({ length: 6 }, (_, k) => (
                <div key={k} style={{ position: 'absolute', left: 0, right: 0, top: `${(k * 157 + frame * 53) % 100}%`, height: `${2 + ((k * 5) % 6)}%`, background: k % 2 ? '#fff' : C.cyan, translate: `${(random(`g${k}${frame}`) - 0.5) * 80}px 0px` }} />
              ))}
            </AbsoluteFill>
          ) : null}
        </AbsoluteFill>
        {flash > 0 ? <AbsoluteFill style={{ background: '#fff', opacity: flash }} /> : null}
      </SceneContext.Provider>
    </TimelineContext.Provider>
  );
};

export const Cut: React.FC<{ lang?: Lang }> = ({ lang = 'en' }) => {
  const frame = useCurrentFrame();
  const tl = TIMELINES[lang];
  let from = 0;
  let bwNow = false;
  const items = SHOTS.map((s, k) => {
    const start = from;
    from += s.d;
    if (frame >= start && frame < from) bwNow = !!s.bw;
    return (
      <Sequence key={k} from={start} durationInFrames={s.d} name={`${k} ${s.v.k === 'scene' ? s.v.id : s.v.k}`}>
        <ShotView shot={s} from={start} />
      </Sequence>
    );
  });
  return (
    <TimelineContext.Provider value={tl}>
      <AbsoluteFill style={{ background: '#000' }}>
        {items}
        <Vignette strength={bwNow ? 0.65 : 0.35} />
        <Grain opacity={bwNow ? 0.3 : 0.14} />
      </AbsoluteFill>
    </TimelineContext.Provider>
  );
};
