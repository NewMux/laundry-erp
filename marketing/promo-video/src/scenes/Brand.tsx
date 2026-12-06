import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useVideoConfig } from 'remotion';
import { NavyBg } from '../components/kit';
import { STR } from '../i18n';
import { BACK, C, CLAMP, IN_OUT, OUT, SANS, tween, useLayout } from '../theme';
import { useScene } from '../timeline';

/**
 * The Ghassla symbol, drawn from the brand artwork's geometry (608×744): a washing-machine door with
 * water in it, a highlight, and two dots. `t` is frames since the build started; `idle` keeps the water moving.
 */
export const Symbol: React.FC<{ size: number; t: number; build?: boolean }> = ({ size, t, build = true }) => {
  const ring = build ? tween(t, 0, 14, 0, 1, IN_OUT) : 1;
  const fill = build ? tween(t, 6, 20, 0, 1, OUT) : 1;
  const arc = build ? tween(t, 12, 20, 0, 1, OUT) : 1;
  const dot1 = build ? tween(t, 14, 22, 0, 1, BACK) : 1;
  const dot2 = build ? tween(t, 17, 25, 0, 1, BACK) : 1;
  const phase = t / 9;
  const level = 440 + (1 - fill) * 300;
  const wave = Array.from({ length: 25 }, (_, k) => {
    const x = 40 + k * 22;
    const y = level + Math.sin(phase + k * 0.42) * 26 * (0.5 + 0.5 * fill) - Math.sin(k * 0.21) * 4;
    return `L ${x} ${y}`;
  }).join(' ');
  const h = size;
  const w = (size * 608) / 744;
  return (
    <svg width={w} height={h} viewBox="0 0 608 744">
      <defs>
        <clipPath id="door">
          <circle cx="304" cy="440" r="242" />
        </clipPath>
      </defs>
      <circle cx="304" cy="440" r="273" fill="none" stroke={C.white} strokeWidth="62" pathLength={1} strokeDasharray={`${ring} 1`} transform="rotate(-90 304 440)" />
      <g clipPath="url(#door)">
        <path d={`M 40 ${level} ${wave} L 590 760 L 40 760 Z`} fill={C.blue} />
      </g>
      <path d="M 120 375 A 196 196 0 0 1 240 255" fill="none" stroke={C.sky} strokeWidth="26" strokeLinecap="round" pathLength={1} strokeDasharray={`${arc} 1`} />
      <circle cx="215" cy="44" r={44 * dot1} fill={C.white} />
      <circle cx="392" cy="44" r={44 * dot2} fill={C.cyan} />
    </svg>
  );
};

// ── "Ghassla." ─────────────────────────────────────────────────────────────────
export const Logo: React.FC = () => {
  const { frame, dur } = useScene();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const size = (portrait ? 420 : 360) * u;
  const word = spring({ frame: frame - 12, fps, config: { damping: 16, stiffness: 140 } });
  const ww = (portrait ? 760 : 680) * u;
  const push = interpolate(frame, [0, dur], [1.0, 1.06], CLAMP);
  return (
    <AbsoluteFill>
      <NavyBg glow={1.6} grid={false} />
      <AbsoluteFill style={{ background: '#fff', opacity: tween(frame, 0, 7, 0.9, 0) }} />
      <AbsoluteFill style={{ scale: push }}>
        <div style={{ position: 'absolute', left: width / 2 - (size * 608) / 744 / 2, top: height * (portrait ? 0.3 : 0.18) }}>
          <Symbol size={size} t={frame + 4} />
        </div>
        <div
          style={{
            position: 'absolute',
            left: (width - ww) / 2,
            top: height * (portrait ? 0.3 : 0.18) + size + 60 * u,
            width: ww,
            opacity: word,
            translate: `0px ${(1 - word) * 50 * u}px`,
          }}
        >
          <Img src={staticFile('brand/wordmark-dark.png')} style={{ width: '100%' }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ── "Book a demo. Link in bio." ────────────────────────────────────────────────
export const Cta: React.FC = () => {
  const { frame, m, dur, tl, ar } = useScene();
  const T = STR[tl.lang];
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const size = (portrait ? 300 : 250) * u;
  const ww = (portrait ? 600 : 520) * u;
  const head = spring({ frame: frame - (m('ctaHead') - 2), fps, config: { damping: 15, stiffness: 140 } });
  const pill = spring({ frame: frame - (m('ctaPill') - 2), fps, config: { damping: 12, stiffness: 160 } });
  const url = tween(frame, m('ctaPill') + 10, m('ctaPill') + 22, 0, 1);
  const bob = Math.sin(frame / 6) * 10 * u;
  const fadeOut = tween(frame, dur - 9, dur, 1, 0);
  const top = height * (portrait ? 0.16 : 0.1);
  return (
    <AbsoluteFill style={{ opacity: fadeOut }}>
      <NavyBg glow={1.3} />
      <div style={{ position: 'absolute', left: width / 2 - (size * 608) / 744 / 2, top }}>
        <Symbol size={size} t={frame + 40} build={false} />
      </div>
      <div style={{ position: 'absolute', left: (width - ww) / 2, top: top + size + 40 * u, width: ww }}>
        <Img src={staticFile('brand/wordmark-dark.png')} style={{ width: '100%' }} />
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: height * (portrait ? 0.53 : 0.56),
          textAlign: 'center',
          fontFamily: SANS,
          fontWeight: 700,
          fontSize: (portrait ? (ar ? 104 : 128) : ar ? 100 : 112) * u,
          letterSpacing: ar ? 0 : '-0.03em',
          direction: ar ? 'rtl' : 'ltr',
          color: C.white,
          opacity: head,
          translate: `0px ${(1 - head) * 60 * u}px`,
        }}
      >
        {T.ctaHead}
      </div>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: height * (portrait ? 0.53 : 0.56) + (portrait ? 190 : 165) * u,
          translate: '-50% 0',
          padding: `${26 * u}px ${56 * u}px`,
          borderRadius: 99,
          background: `linear-gradient(135deg, ${C.blue}, ${C.cyan})`,
          boxShadow: `0 ${16 * u}px ${50 * u}px rgba(47,128,255,0.5)`,
          fontFamily: SANS,
          fontWeight: 600,
          fontSize: (portrait ? 58 : 52) * u,
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          gap: 22 * u,
          direction: ar ? 'rtl' : 'ltr',
          opacity: pill,
          scale: interpolate(pill, [0, 1], [0.7, 1]),
          whiteSpace: 'nowrap',
        }}
      >
        {T.ctaPill}
        <svg width={50 * u} height={50 * u} viewBox="0 0 24 24" style={{ translate: `0px ${bob}px` }}>
          <path d="M12 4 v14 M6 12 l6 6 6-6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: height * (portrait ? 0.07 : 0.06),
          textAlign: 'center',
          fontFamily: SANS,
          color: C.sky,
          opacity: url,
        }}
      >
        <div style={{ fontSize: (portrait ? 46 : 40) * u, fontWeight: 600, color: C.white, letterSpacing: '0.02em' }}>ghassla.com</div>
        <div style={{ fontSize: (portrait ? 30 : 28) * u, marginTop: 10 * u, opacity: 0.8 }}>{T.ctaLine}</div>
      </div>
    </AbsoluteFill>
  );
};
