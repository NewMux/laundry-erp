import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, useVideoConfig } from 'remotion';
import { NavyBg, Panel, Phone } from '../components/kit';
import { STR, plain } from '../i18n';
import { BACK, C, CLAMP, DISPLAY_AR, IN_OUT, OUT, SANS, SERIF, tween, useLayout } from '../theme';
import { useScene, useTimeline } from '../timeline';

export const MoveIcon: React.FC<{ kind: 'tag' | 'chat' | 'wallet'; size: number }> = ({ kind, size }) => (
  <svg width={size} height={size} viewBox="0 0 64 64">
    <defs>
      <linearGradient id={`ig-${kind}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={C.cyan} />
        <stop offset="100%" stopColor={C.blue} />
      </linearGradient>
    </defs>
    {kind === 'tag' ? (
      <g>
        <path d="M10 14 h30 l14 18 -14 18 h-30 a4 4 0 0 1 -4 -4 v-28 a4 4 0 0 1 4 -4 z" fill={`url(#ig-${kind})`} />
        <circle cx="44" cy="32" r="3.5" fill={C.deep} />
        {[14, 18, 20, 24, 27, 29, 33].map((x, k) => (
          <rect key={x} x={x} y="22" width={k % 3 === 0 ? 2.6 : 1.4} height="20" fill={C.deep} />
        ))}
      </g>
    ) : kind === 'chat' ? (
      <g>
        <path d="M12 12 h40 a6 6 0 0 1 6 6 v20 a6 6 0 0 1 -6 6 h-22 l-12 10 v-10 h-6 a6 6 0 0 1 -6 -6 v-20 a6 6 0 0 1 6 -6 z" fill={`url(#ig-${kind})`} />
        <path d="M22 28 l5 5 l9 -10" fill="none" stroke={C.deep} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M31 33 l1 1 l9 -10" fill="none" stroke={C.deep} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    ) : (
      <g>
        <rect x="8" y="16" width="48" height="34" rx="7" fill={`url(#ig-${kind})`} />
        <path d="M14 16 l26 -8 a4 4 0 0 1 5 3 l1 5" fill="none" stroke={C.cyan} strokeWidth="3.5" />
        <rect x="38" y="27" width="18" height="12" rx="4" fill={C.deep} />
        <circle cx="45" cy="33" r="2.6" fill={C.cyan} />
      </g>
    )}
  </svg>
);

const MOVES = [
  { kind: 'tag', n: '01' },
  { kind: 'chat', n: '02' },
  { kind: 'wallet', n: '03' },
] as const;

const MoveCard: React.FC<{ m: (typeof MOVES)[number]; w: number; style?: React.CSSProperties }> = ({ m, w, style }) => {
  const { u } = useLayout();
  const tl = useTimeline();
  const ar = tl.lang === 'ar';
  const label = STR[tl.lang].moves[MOVES.indexOf(m)];
  return (
    <div
      style={{
        position: 'absolute',
        width: w,
        height: w * 1.22,
        borderRadius: 34 * u,
        background: 'linear-gradient(160deg, rgba(255,255,255,0.12), rgba(255,255,255,0.03))',
        border: `${1.5 * u}px solid rgba(156,194,255,0.28)`,
        boxShadow: `0 ${24 * u}px ${70 * u}px rgba(0,0,0,0.45), inset 0 ${1 * u}px 0 rgba(255,255,255,0.15)`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: w * 0.08,
        fontFamily: SANS,
        color: C.white,
        ...style,
      }}
    >
      <div style={{ position: 'absolute', top: w * 0.07, left: w * 0.09, fontSize: w * 0.1, opacity: 0.6, fontWeight: 600, letterSpacing: '0.08em' }}>{m.n}</div>
      <MoveIcon kind={m.kind} size={w * 0.46} />
      <div style={{ fontFamily: ar ? DISPLAY_AR : SERIF, fontStyle: ar ? 'normal' : 'italic', fontWeight: ar ? 700 : 400, fontSize: w * (ar ? 0.13 : 0.15), lineHeight: ar ? 1.3 : 1, textAlign: 'center', padding: `0 ${w * 0.08}px`, direction: ar ? 'rtl' : 'ltr' }}>{label}</div>
    </div>
  );
};

// ── "The fix? Three simple moves." ─────────────────────────────────────────────
export const Fix: React.FC = () => {
  const { frame, m: mark } = useScene();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const cw = (portrait ? 300 : 330) * u;
  const gap = (portrait ? 28 : 60) * u;
  const total = cw * 3 + gap * 2;
  const y = height * (portrait ? 0.6 : 0.6) - (cw * 1.22) / 2;
  // a glitchy entrance from black-and-white into colour
  const glitch = frame < 6;
  return (
    <AbsoluteFill>
      <NavyBg />
      {MOVES.map((m, k) => {
        const at = mark(['card1', 'card2', 'card3'][k]);
        const p = spring({ frame: frame - at, fps, config: { damping: 13, stiffness: 140, mass: 0.8 } });
        return (
          <MoveCard
            key={m.n}
            m={m}
            w={cw}
            style={{
              left: (width - total) / 2 + k * (cw + gap),
              top: y,
              opacity: frame >= at ? Math.min(1, p * 1.5) : 0,
              translate: `0px ${(1 - p) * 220 * u}px`,
              rotate: `${(1 - p) * (k - 1) * 10}deg`,
            }}
          />
        );
      })}
      {glitch ? (
        <AbsoluteFill style={{ mixBlendMode: 'difference' }}>
          {Array.from({ length: 7 }, (_, k) => (
            <div key={k} style={{ position: 'absolute', left: 0, right: 0, top: ((k * 137 + frame * 61) % 100) + '%', height: (4 + ((k * 7) % 9)) * u * 6, background: k % 2 ? '#fff' : C.cyan, opacity: 0.8 }} />
          ))}
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

// ── "#1 Tag every piece" and friends ───────────────────────────────────────────
export const Title: React.FC<{ n: string; id: string; bg: string }> = ({ n, id, bg }) => {
  const { frame, w, dur, tl, ar, shot } = useScene();
  const words = tl.titles[id];
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 160, mass: 0.9 } });
  const big = (portrait ? 430 : 380) * u;
  const sub = (portrait ? 104 : 96) * u;
  const zoom = interpolate(frame, [0, dur], [1.12, 1.0], CLAMP);
  const subWords: { i: number; text: string }[] = [];
  for (let i = words[0]; i <= words[1]; i++) subWords.push({ i, text: plain(tl.words[i].text).replace(/[.,،…]+$/, '') });
  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <AbsoluteFill style={{ scale: zoom }}>
        <Img src={shot(bg)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(14px) brightness(0.36) saturate(0.9)' }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 45%, rgba(47,128,255,0.25) 0%, rgba(3,8,20,0.55) 60%, rgba(3,8,20,0.9) 100%)` }} />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: height * (portrait ? 0.3 : 0.24),
          textAlign: 'center',
          fontFamily: SERIF,
          fontStyle: 'italic',
          fontSize: big,
          lineHeight: 1,
          color: C.white,
          scale: interpolate(pop, [0, 1], [1.6, 1]),
          opacity: Math.min(1, pop * 2),
          textShadow: `0 0 ${60 * u}px rgba(62,200,240,0.55), 0 ${10 * u}px ${40 * u}px rgba(0,0,0,0.6)`,
        }}
      >
        <span style={{ fontSize: big * 0.62, verticalAlign: 'top', marginRight: 6 * u, color: C.cyan }}>#</span>
        {n}
      </div>
      <div
        style={{
          position: 'absolute',
          left: width * 0.06,
          right: width * 0.06,
          top: height * (portrait ? 0.3 : 0.24) + big * 1.06,
          textAlign: 'center',
          textWrap: 'balance',
          direction: ar ? 'rtl' : 'ltr',
          fontFamily: ar ? DISPLAY_AR : SERIF,
          fontStyle: ar ? 'normal' : 'italic',
          fontWeight: ar ? 700 : 400,
          fontSize: sub * (ar ? 0.92 : 1),
          lineHeight: ar ? 1.45 : 1.05,
          color: C.white,
        }}
      >
        {subWords.map(({ i, text }) => {
          const at = w(i);
          const p = tween(frame, at - 1, at + 5, 0, 1);
          return (
            <span key={i} style={{ display: 'inline-block', margin: `0 ${sub * 0.13}px`, opacity: p, translate: `0px ${(1 - p) * 30 * u}px`, filter: p < 1 ? `blur(${(1 - p) * 8 * u}px)` : undefined, textShadow: `0 ${4 * u}px ${24 * u}px rgba(0,0,0,0.7)` }}>
              {text}
            </span>
          );
        })}
      </div>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: height * (portrait ? 0.3 : 0.24) + big * 1.06 + sub * (portrait ? 2.6 : 1.5),
          height: 3 * u,
          width: tween(frame, w(words[0]), w(words[1]) + 8, 0, (portrait ? 420 : 520) * u, IN_OUT),
          translate: '-50% 0',
          background: `linear-gradient(90deg, transparent, ${C.cyan}, transparent)`,
        }}
      />
    </AbsoluteFill>
  );
};

// ── "Three moves. One system." ──────────────────────────────────────────────────
export const System: React.FC = () => {
  const { frame, m: mark, dur, shot } = useScene();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const merge = mark('systemMerge');
  const cw = (portrait ? 260 : 280) * u;
  const cy = height * (portrait ? 0.52 : 0.55);
  const m = tween(frame, merge - 4, merge + 10, 0, 1, IN_OUT);
  const reveal = spring({ frame: frame - (merge + 2), fps, config: { damping: 15, stiffness: 110 } });
  const lw = portrait ? width * 0.86 : width * 0.56;
  const lh = lw * 0.625 + 44 * u;
  const ph = portrait ? height * 0.36 : height * 0.62;
  return (
    <AbsoluteFill>
      <NavyBg glow={1.3} />
      {MOVES.map((mv, k) => {
        const at = k * 4;
        const p = spring({ frame: frame - at, fps, config: { damping: 14, stiffness: 150 } });
        const spread = (portrait ? 300 : 380) * u;
        const x0 = width / 2 + (k - 1) * spread - cw / 2;
        const x = interpolate(m, [0, 1], [x0, width / 2 - cw / 2]);
        return (
          <MoveCard
            key={mv.n}
            m={mv}
            w={cw}
            style={{
              left: x,
              top: cy - (cw * 1.22) / 2,
              opacity: Math.min(1, 0.5 + p) * (1 - m),
              scale: interpolate(m, [0, 1], [1, 0.5]),
              translate: `0px ${(1 - p) * 200 * u}px`,
              rotate: `${(1 - m) * (k - 1) * 6}deg`,
            }}
          />
        );
      })}
      {frame >= merge - 2 ? (
        <AbsoluteFill style={{ opacity: Math.min(1, reveal * 1.4), scale: interpolate(reveal, [0, 1], [0.7, 1]) }}>
          <Panel
            src={shot('d-dashboard.jpg')}
            img={{ w: 2880, h: 1800 }}
            from={{ x: 0, y: 0, w: 2880, h: 1800 }}
            w={lw}
            h={lh}
            chrome
            style={{ left: width / 2 - lw / 2 - (portrait ? 0 : 120 * u), top: cy - lh / 2 - (portrait ? 140 * u : 0) }}
          />
          <Phone
            src={shot('app-live-03-track-06.jpg')}
            h={ph}
            style={{ left: width / 2 + (portrait ? lw * 0.18 : lw * 0.36), top: cy - ph / 2 + (portrait ? 230 * u : 40 * u), rotate: '4deg' }}
          />
          <div
            style={{
              position: 'absolute',
              left: width / 2 - (portrait ? lw * 0.5 : lw * 0.62),
              top: cy + (portrait ? 120 * u : 70 * u),
              width: (portrait ? 250 : 230) * u,
              rotate: '-6deg',
              boxShadow: `0 ${20 * u}px ${50 * u}px rgba(0,0,0,0.5)`,
              borderRadius: 6 * u,
              overflow: 'hidden',
              height: (portrait ? 420 : 380) * u,
            }}
          >
            <Img src={shot('print-receipt.jpg')} style={{ width: '100%' }} />
          </div>
        </AbsoluteFill>
      ) : null}
      <AbsoluteFill style={{ background: '#fff', opacity: frame >= merge ? tween(frame, merge, merge + 6, 0.35, 0) : 0 }} />
      <div style={{ display: 'none' }}>{dur}</div>
    </AbsoluteFill>
  );
};
