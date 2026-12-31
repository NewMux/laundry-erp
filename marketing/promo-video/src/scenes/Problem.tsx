import React from 'react';
import { AbsoluteFill, interpolate, random, spring, useVideoConfig } from 'remotion';
import { STR } from '../i18n';
import { BACK, C, CLAMP, HAND, HAND_AR, IN_OUT, OUT, SANS, tween, useLayout } from '../theme';
import { useScene } from '../timeline';

const BW: React.CSSProperties = { filter: 'grayscale(1) contrast(1.18) brightness(0.92)' };

/** Small random camera shake for `len` frames after `at`. */
const shake = (frame: number, at: number, len: number, amp: number) => {
  if (frame < at || frame > at + len) return '0px 0px';
  const k = 1 - (frame - at) / len;
  return `${(random(`sx${frame}`) - 0.5) * 2 * amp * k}px ${(random(`sy${frame}`) - 0.5) * 2 * amp * k}px`;
};

// ── 1. "Most laundries don't lose money in the machines." ──────────────────────
export const Machines: React.FC = () => {
  const { frame, dur } = useScene();
  const { width, height, u } = useLayout();
  const size = Math.min(width * 1.02, height * 0.9);
  const spin = frame * 7.5;
  const slosh = frame / 7;
  const holes: React.ReactNode[] = [];
  for (const [r, n] of [
    [110, 14],
    [170, 22],
    [230, 30],
    [290, 38],
    [338, 46],
  ] as const) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      holes.push(<circle key={`${r}-${k}`} cx={500 + r * Math.cos(a)} cy={500 + r * Math.sin(a)} r={7} fill="#171717" />);
    }
  }
  // Tumbling laundry: crumpled shirt-like shapes with a sleeve, in mid greys.
  const cloth = 'M-95,-30 C-80,-85 -20,-70 5,-95 C30,-120 75,-80 70,-40 C110,-35 125,10 95,35 C70,60 85,95 35,90 C0,88 -15,110 -50,95 C-90,80 -70,45 -105,25 C-130,10 -110,-15 -95,-30 Z';
  const sleeve = 'M60,-45 C95,-70 135,-55 140,-25 C145,0 120,10 100,0 C85,-8 70,-20 60,-45 Z';
  const clothes = [
    { a: 20, r: 170, s: 1.05, c: '#b9b9b9' },
    { a: 105, r: 215, s: 0.85, c: '#6a6a6a' },
    { a: 190, r: 150, s: 0.95, c: '#d4d4d4' },
    { a: 275, r: 220, s: 0.8, c: '#4e4e4e' },
    { a: 330, r: 95, s: 0.7, c: '#9a9a9a' },
  ];
  const zoom = interpolate(frame, [0, dur], [1.18, 1.02], CLAMP);
  return (
    <AbsoluteFill style={{ ...BW, background: 'radial-gradient(circle at 50% 45%, #cfcfcf 0%, #8e8e8e 55%, #3a3a3a 100%)' }}>
      <AbsoluteFill style={{ scale: zoom, translate: shake(frame, 0, dur, 2.2 * u) }}>
        <svg width={size} height={size} viewBox="0 0 1000 1000" style={{ position: 'absolute', left: (width - size) / 2, top: (height - size) / 2 }}>
          <defs>
            <radialGradient id="chrome" cx="40%" cy="35%" r="75%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#a7a7a7" />
              <stop offset="80%" stopColor="#e9e9e9" />
              <stop offset="100%" stopColor="#5c5c5c" />
            </radialGradient>
            <radialGradient id="glass" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3b3b3b" />
              <stop offset="100%" stopColor="#0c0c0c" />
            </radialGradient>
            <clipPath id="drumClip">
              <circle cx="500" cy="500" r="372" />
            </clipPath>
            <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.08" />
            </linearGradient>
          </defs>
          <circle cx="500" cy="500" r="480" fill="url(#chrome)" />
          <circle cx="500" cy="500" r="418" fill="#1b1b1b" stroke="#4a4a4a" strokeWidth="10" />
          <circle cx="500" cy="500" r="385" fill="url(#glass)" />
          <g clipPath="url(#drumClip)">
            <g transform={`rotate(${spin} 500 500)`}>
              <circle cx="500" cy="500" r="372" fill="#343434" />
              {holes}
              {[0, 120, 240].map((a) => (
                <rect key={a} x="485" y="128" width="30" height="110" rx="12" fill="#5a5a5a" transform={`rotate(${a} 500 500)`} />
              ))}
            </g>
            {clothes.map((c, k) => {
              const a = ((c.a + spin * 0.55 + Math.sin(frame / 9 + k) * 18) * Math.PI) / 180;
              const fall = Math.max(0, Math.sin(a)) * 40;
              const x = 500 + c.r * Math.cos(a);
              const y = 520 + c.r * 0.75 * Math.sin(a) + fall;
              return (
                <g key={k} transform={`translate(${x} ${y}) rotate(${spin * (k % 2 ? 0.9 : -0.7) + k * 40}) scale(${c.s * 1.35})`}>
                  <path d={sleeve} fill={c.c} stroke="#000" strokeOpacity={0.35} strokeWidth={3} />
                  <path d={cloth} fill={c.c} stroke="#000" strokeOpacity={0.35} strokeWidth={3} />
                  <path d="M-60,-20 C-20,-40 20,-10 50,-30 M-40,30 C0,10 30,40 60,20 M-20,-60 C0,-40 -10,-10 10,10" fill="none" stroke="#000" strokeOpacity={0.28} strokeWidth={5} strokeLinecap="round" />
                  <path d={cloth} fill="url(#water)" opacity={0.35} transform="scale(0.6) translate(-20 -30)" />
                </g>
              );
            })}
            <path
              d={`M 100 ${690 + Math.sin(slosh) * 14} ${Array.from({ length: 22 }, (_, k) => {
                const x = 100 + k * 40;
                return `L ${x} ${690 + Math.sin(slosh + k * 0.55) * 18 + Math.sin(slosh * 1.7 + k) * 6}`;
              }).join(' ')} L 900 1000 L 100 1000 Z`}
              fill="url(#water)"
            />
            {Array.from({ length: 14 }, (_, k) => {
              const bx = 180 + random(`bx${k}`) * 640;
              const by = 900 - ((frame * (2 + random(`bv${k}`) * 3) + random(`by${k}`) * 300) % 260);
              return <circle key={k} cx={bx} cy={by} r={4 + random(`br${k}`) * 8} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={2} />;
            })}
          </g>
          <path d="M 250 330 A 300 300 0 0 1 470 200" fill="none" stroke="#fff" strokeOpacity={0.28} strokeWidth={26} strokeLinecap="round" />
          <path d="M 230 410 A 300 300 0 0 1 245 370" fill="none" stroke="#fff" strokeOpacity={0.2} strokeWidth={18} strokeLinecap="round" />
          <rect x="905" y="430" width="44" height="140" rx="20" fill="#bdbdbd" stroke="#555" strokeWidth="4" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ── 2. "They lose it… at the counter." ─────────────────────────────────────────
export const Counter: React.FC = () => {
  const { frame, m, dur, tl, ar } = useScene();
  const T = STR[tl.lang];
  const TICKETS = T.tickets;
  const hand = ar ? HAND_AR : HAND;
  const { width, height, u, portrait } = useLayout();
  const { fps } = useVideoConfig();
  const tw = 300 * u;
  const th = 400 * u;
  const hit = m('counterHit');
  const punch = tween(frame, hit, hit + 10, 1.07, 1);
  return (
    <AbsoluteFill style={{ ...BW, background: '#2b2723' }}>
      <AbsoluteFill
        style={{
          backgroundImage:
            'repeating-linear-gradient(92deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 2px, transparent 2px, transparent 23px), repeating-linear-gradient(88deg, rgba(0,0,0,0.25) 0px, rgba(0,0,0,0.25) 1px, transparent 1px, transparent 61px)',
        }}
      />
      <AbsoluteFill style={{ scale: frame >= hit ? punch : 1, translate: shake(frame, hit, 12, 14 * u) }}>
        {TICKETS.map(([no, lines, total], k) => {
          const at = 2 + k * 4;
          const fx = width / 2 + (random(`tx${k}`) - 0.5) * (portrait ? 0.62 : 0.55) * width - tw / 2;
          const fy = height / 2 + (random(`ty${k}`) - 0.5) * (portrait ? 0.62 : 0.6) * height - th / 2;
          const rot = (random(`tr${k}`) - 0.5) * 50;
          const pr = spring({ frame: frame - at, fps, config: { damping: 14, stiffness: 120, mass: 0.7 } });
          const y = interpolate(pr, [0, 1], [-height * 0.9, 0]);
          const bounce = frame >= hit ? tween(frame, hit, hit + 8, -8 * u * (k % 3), 0) : 0;
          const color = k % 3 === 0 ? '#F3EFE6' : k % 3 === 1 ? '#F1D5DC' : '#F0E5B2';
          if (frame < at) return null;
          return (
            <div
              key={no}
              style={{
                position: 'absolute',
                left: fx,
                top: fy + y + bounce,
                width: tw,
                height: th,
                rotate: `${rot + (1 - pr) * 40}deg`,
                background: color,
                borderRadius: 4 * u,
                boxShadow: `0 ${10 * u}px ${30 * u}px rgba(0,0,0,0.55)`,
                padding: 22 * u,
                fontFamily: SANS,
                color: '#222',
                direction: ar ? 'rtl' : 'ltr',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: (ar ? 22 : 17) * u, letterSpacing: ar ? 0 : '0.14em', fontWeight: 700 }}>
                <span>{T.ticketHead}</span>
                <span style={{ color: '#B3261E', fontFamily: 'Courier New, monospace', letterSpacing: 0, fontSize: 24 * u, direction: 'ltr' }}>{ar ? `${no} ${T.ticketNo}` : `${T.ticketNo} ${no}`}</span>
              </div>
              <div style={{ borderTop: `${2 * u}px dashed #888`, margin: `${12 * u}px 0` }} />
              {lines.map((l) => (
                <div key={l} style={{ fontFamily: hand, fontSize: (ar ? 40 : 44) * u, lineHeight: ar ? 1.3 : 1.12, color: '#1a237e' }}>
                  {l}
                </div>
              ))}
              <div style={{ position: 'absolute', left: 22 * u, right: 22 * u, bottom: 22 * u, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: `${2 * u}px solid #999`, paddingTop: 8 * u }}>
                <span style={{ fontSize: (ar ? 20 : 17) * u, letterSpacing: ar ? 0 : '0.12em', fontWeight: 600 }}>{T.ticketTotal}</span>
                <span style={{ fontFamily: hand, fontSize: (ar ? 40 : 46) * u, color: '#1a237e' }}>{total}</span>
              </div>
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ background: '#fff', opacity: frame >= hit ? tween(frame, hit, hit + 5, 0.55, 0) : 0 }} />
      <div style={{ display: 'none' }}>{dur}</div>
    </AbsoluteFill>
  );
};

// ── 3. "A shirt goes missing." ──────────────────────────────────────────────────
const Shirt: React.FC<{ w: number }> = ({ w }) => (
  <svg width={w} height={w * 1.25} viewBox="0 0 200 250">
    <path d="M70 10 L130 10 L190 50 L170 100 L150 88 L150 245 L50 245 L50 88 L30 100 L10 50 Z" fill="#e8e8e8" stroke="#9a9a9a" strokeWidth="3" />
    <path d="M85 10 L100 40 L115 10" fill="none" stroke="#9a9a9a" strokeWidth="3" />
    {[70, 105, 140, 175].map((y) => (
      <circle key={y} cx="100" cy={y} r="3.5" fill="#888" />
    ))}
    <rect x="45" y="5" width="110" height="242" rx="10" fill="#fff" opacity="0.18" />
  </svg>
);

export const Missing: React.FC = () => {
  const { frame, m } = useScene();
  const { width, height, u, portrait } = useLayout();
  const gap = (portrait ? 400 : 330) * u;
  const railY = height * (portrait ? 0.27 : 0.2);
  const n = 11;
  const empty = 6;
  const stop = Math.max(8, m('missingHit') - 2);
  const travel = gap * 7;
  const offset = interpolate(frame, [0, stop], [travel, 0], { ...CLAMP, easing: OUT });
  const sinceStop = Math.max(0, frame - stop);
  const swing = frame >= stop ? 9 * Math.sin(sinceStop / 3.2) * Math.exp(-sinceStop / 18) : -6;
  const circle = tween(frame, m('missingHit'), m('missingHit') + 10, 0, 1, IN_OUT);
  const cx = width / 2;
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, #3d3d3d 0%, #1c1c1c 100%)' }}>
      <AbsoluteFill style={BW}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: railY - 9 * u, height: 18 * u, background: 'linear-gradient(180deg,#f2f2f2,#8a8a8a 60%,#4a4a4a)', boxShadow: `0 ${6 * u}px ${18 * u}px rgba(0,0,0,0.5)` }} />
        {Array.from({ length: n }, (_, k) => {
          const x = cx + (k - empty) * gap + offset;
          const isEmpty = k === empty;
          const rot = isEmpty ? swing : Math.sin((frame + k * 7) / 9) * (frame < stop ? 4 : 1.2);
          return (
            <div key={k} style={{ position: 'absolute', left: x, top: railY, width: 0, height: 0, rotate: `${rot}deg`, transformOrigin: '0 0' }}>
              <svg width={180 * u} height={150 * u} viewBox="0 0 180 150" style={{ position: 'absolute', left: -90 * u, top: -20 * u }}>
                <path d="M90 60 L90 30 C90 8 112 8 112 24 C112 34 100 36 96 30" fill="none" stroke="#cfcfcf" strokeWidth="6" strokeLinecap="round" />
                <path d="M90 60 L18 120 L162 120 Z" fill="none" stroke="#d8d8d8" strokeWidth="6" strokeLinejoin="round" />
              </svg>
              {!isEmpty ? (
                <div style={{ position: 'absolute', left: -150 * u, top: 66 * u }}>
                  <Shirt w={300 * u} />
                </div>
              ) : null}
              <div
                style={{
                  position: 'absolute',
                  left: 26 * u,
                  top: 46 * u,
                  width: 92 * u,
                  height: 56 * u,
                  background: '#f1ede3',
                  borderRadius: 4 * u,
                  rotate: '8deg',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: HAND,
                  fontSize: 36 * u,
                  color: '#111',
                  boxShadow: `0 ${4 * u}px ${10 * u}px rgba(0,0,0,0.5)`,
                }}
              >
                {4465 + k}
              </div>
            </div>
          );
        })}
      </AbsoluteFill>
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        <ellipse
          cx={cx + 20 * u}
          cy={railY + 250 * u}
          rx={240 * u}
          ry={330 * u}
          fill="none"
          stroke={C.red}
          strokeWidth={9 * u}
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1.08 1.2"
          strokeDashoffset={1.08 * (1 - circle)}
          transform={`rotate(-8 ${cx} ${railY + 250 * u})`}
          opacity={circle > 0 ? 0.92 : 0}
        />
      </svg>
      <div style={{ position: 'absolute', left: cx + 140 * u, top: railY + 300 * u, fontFamily: HAND, fontSize: 150 * u, color: C.red, opacity: tween(frame, m('missingHit') + 6, m('missingHit') + 10, 0, 1), rotate: '12deg' }}>?</div>
    </AbsoluteFill>
  );
};

// ── 4. "A customer calls three times." ─────────────────────────────────────────
export const Calls: React.FC = () => {
  const { frame, m, tl } = useScene();
  const T = STR[tl.lang];
  const { width, height, u, portrait } = useLayout();
  const buzzes = [m('buzz1'), m('buzz2'), m('buzz3')];
  const count = buzzes.filter((b) => frame >= b).length;
  let jitter = 0;
  for (const b of buzzes) if (frame >= b && frame < b + 12) jitter = Math.sin((frame - b) * 2.6) * 9 * u * (1 - (frame - b) / 12);
  const ph = portrait ? height * 0.6 : height * 0.68;
  const pw = ph * 0.4952;
  const last = buzzes.filter((b) => frame >= b).pop();
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 40%, #3a3a3a 0%, #121212 70%)' }}>
      <AbsoluteFill style={BW}>
        {buzzes.map((b, k) =>
          frame >= b ? (
            <div
              key={k}
              style={{
                position: 'absolute',
                left: width / 2,
                top: height * (portrait ? 0.4 : 0.42),
                width: 0,
                height: 0,
              }}
            >
              {[0, 8].map((d) => {
                const p = tween(frame, b + d, b + d + 26, 0, 1);
                const r = ph * (0.45 + p * 0.5);
                return <div key={d} style={{ position: 'absolute', left: -r, top: -r, width: 2 * r, height: 2 * r, borderRadius: 999, border: `${3 * u}px solid rgba(255,255,255,${0.35 * (1 - p)})` }} />;
              })}
            </div>
          ) : null,
        )}
        <div
          style={{
            position: 'absolute',
            left: width / 2 - pw / 2 + jitter,
            top: height * (portrait ? 0.4 : 0.42) - ph / 2,
            width: pw,
            height: ph,
            rotate: '-7deg',
            borderRadius: pw * 0.15,
            background: 'linear-gradient(145deg,#4a4f58,#0b0d11 40%,#22262d)',
            padding: ph * 0.017,
            boxShadow: `0 ${30 * u}px ${80 * u}px rgba(0,0,0,0.7)`,
          }}
        >
          <div style={{ width: '100%', height: '100%', borderRadius: pw * 0.125, overflow: 'hidden', background: 'linear-gradient(180deg,#4a4a4a 0%,#1d1d1d 60%,#111 100%)', position: 'relative', fontFamily: SANS, color: '#fff', textAlign: 'center' }}>
            <div style={{ marginTop: ph * 0.12, fontSize: ph * 0.026, opacity: 0.7 }}>{T.callIncoming}</div>
            <div style={{ margin: `${ph * 0.03}px auto`, width: ph * 0.14, height: ph * 0.14, borderRadius: 999, background: '#8d8d8d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: ph * 0.07, fontWeight: 600 }}>{T.callInitial}</div>
            <div style={{ fontSize: ph * 0.05, fontWeight: 600 }}>{T.callName}</div>
            <div style={{ fontSize: ph * 0.026, opacity: 0.7, marginTop: ph * 0.01 }}>
              {T.callMobile} · <span style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>+973 3900 1234</span>
            </div>
            <div style={{ position: 'absolute', bottom: ph * 0.1, left: 0, right: 0, display: 'flex', justifyContent: 'space-around' }}>
              {['#d84a4a', '#3bb55e'].map((c, k) => (
                <div key={c} style={{ width: ph * 0.1, height: ph * 0.1, borderRadius: 999, background: c, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width={ph * 0.05} height={ph * 0.05} viewBox="0 0 24 24" style={{ rotate: k === 0 ? '135deg' : '0deg' }}>
                    <path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1-9.4 0-17-7.6-17-17 0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z" fill="#fff" />
                  </svg>
                </div>
              ))}
            </div>
          </div>
        </div>
      </AbsoluteFill>
      {count > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: width / 2 + pw * 0.36 + jitter,
            top: height * (portrait ? 0.4 : 0.42) - ph / 2 - 30 * u,
            width: 92 * u,
            height: 92 * u,
            borderRadius: 999,
            background: C.red,
            color: '#fff',
            fontFamily: SANS,
            fontWeight: 700,
            fontSize: 54 * u,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: `0 ${8 * u}px ${24 * u}px rgba(229,72,77,0.5)`,
            scale: last !== undefined ? tween(frame, last, last + 8, 1.5, 1, BACK) : 1,
          }}
        >
          {count}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ── 5. "A notebook full of debts… that nobody collects." ──────────────────────
export const Notebook: React.FC = () => {
  const { frame, m, dur, tl, ar } = useScene();
  const T = STR[tl.lang];
  const DEBTS = T.debts;
  const hand = ar ? HAND_AR : HAND;
  const { width, height, u, portrait } = useLayout();
  const line = 74 * u;
  // In Arabic the page runs right to left: margin, holes and amounts mirror.
  const left = ar ? (portrait ? 110 : 520) * u : (portrait ? 150 : 520) * u;
  const right = ar ? width - (portrait ? 150 : 520) * u : width - (portrait ? 110 : 520) * u;
  const ovalX = ar ? left + 230 * u : right - 230 * u;
  const top0 = height * (portrait ? 0.24 : 0.14);
  const circle = tween(frame, m('owedCircle'), m('owedCircle') + 12, 0, 1, IN_OUT);
  const cam = interpolate(frame, [0, dur], [1.16, 1.0], CLAMP);
  const totalY = top0 + (DEBTS.length + 1.2) * line;
  return (
    <AbsoluteFill style={{ background: '#1a1a1a' }}>
      <AbsoluteFill style={{ scale: cam, rotate: `${interpolate(frame, [0, dur], [-4, -1.5], CLAMP)}deg` }}>
        <AbsoluteFill style={{ ...BW }}>
          <AbsoluteFill
            style={{
              background: '#EEEADF',
              backgroundImage: `repeating-linear-gradient(180deg, transparent 0px, transparent ${line - 2 * u}px, rgba(70,110,200,0.45) ${line - 2 * u}px, rgba(70,110,200,0.45) ${line}px)`,
              backgroundPosition: `0 ${top0 % line + line * 0.25}px`,
            }}
          />
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: ar ? right + 30 * u : left - 30 * u, width: 3 * u, background: 'rgba(210,60,60,0.6)' }} />
          {Array.from({ length: 9 }, (_, k) => (
            <div key={k} style={{ position: 'absolute', left: ar ? width - 68 * u : 34 * u, top: height * 0.06 + k * height * 0.11, width: 34 * u, height: 34 * u, borderRadius: 99, background: '#1a1a1a' }} />
          ))}
          {DEBTS.map(([who, amt, paid], k) => {
            const at = 3 + k * 7;
            const p = tween(frame, at, at + 9, 0, 1, IN_OUT);
            return (
              <div
                key={who}
                style={{
                  position: 'absolute',
                  left,
                  width: right - left,
                  top: top0 + k * line - line * 0.78,
                  height: line,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  fontFamily: hand,
                  fontSize: (ar ? 52 : 60) * u,
                  color: '#1b2a6b',
                  direction: ar ? 'rtl' : 'ltr',
                  clipPath: ar ? `inset(0 0 0 ${(1 - p) * 100}%)` : `inset(0 ${(1 - p) * 100}% 0 0)`,
                }}
              >
                <span style={{ textDecoration: paid ? 'line-through' : 'none', textDecorationThickness: 4 * u }}>{who}</span>
                <span>{amt}</span>
              </div>
            );
          })}
        </AbsoluteFill>
        <div
          style={{
            position: 'absolute',
            left,
            width: right - left,
            top: totalY - line * 0.78,
            display: 'flex',
            justifyContent: 'flex-end',
            direction: ar ? 'rtl' : 'ltr',
            fontFamily: hand,
            fontSize: (ar ? 64 : 78) * u,
            fontWeight: 700,
            color: C.red,
            opacity: tween(frame, m('owedShow') - 4, m('owedShow') + 2, 0, 1),
          }}
        >
          {T.owed}
        </div>
        <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
          <ellipse
            cx={ovalX}
            cy={totalY - line * 0.3}
            rx={300 * u}
            ry={70 * u}
            fill="none"
            stroke={C.red}
            strokeWidth={7 * u}
            pathLength={1}
            strokeDasharray="1.1 1.2"
            strokeDashoffset={1.1 * (1 - circle)}
            transform={`rotate(-3 ${ovalX} ${totalY})`}
            opacity={circle > 0 ? 0.9 : 0}
          />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
