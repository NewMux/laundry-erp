import React from 'react';
import { AbsoluteFill, Img, interpolate, random, staticFile, useCurrentFrame } from 'remotion';
import { C, CLAMP, OUT, SANS, tween, useLayout } from '../theme';

export type Rect = { x: number; y: number; w: number; h: number };

/** Film grain: one of six noise tiles per frame, at a random offset. */
export const Grain: React.FC<{ opacity: number }> = ({ opacity }) => {
  const frame = useCurrentFrame();
  const { width, height } = useLayout();
  const size = Math.max(width, height) * 1.25;
  const k = frame % 6;
  const ox = -random(`gx${frame}`) * (size - width);
  const oy = -random(`gy${frame}`) * (size - height);
  if (opacity <= 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'overlay', opacity, overflow: 'hidden' }}>
      <Img src={staticFile(`grain/g${k}.png`)} style={{ position: 'absolute', left: ox, top: oy, width: size, height: size }} />
    </AbsoluteFill>
  );
};

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.55 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: 'none',
      background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${strength}) 100%)`,
    }}
  />
);

/** The brand backdrop: deep navy, a faint grid and a slow blue glow. */
export const NavyBg: React.FC<{ glow?: number; grid?: boolean }> = ({ glow = 1, grid = true }) => {
  const frame = useCurrentFrame();
  const { u, width, height } = useLayout();
  const gx = width * (0.5 + 0.18 * Math.sin(frame / 70));
  const gy = height * (0.42 + 0.1 * Math.cos(frame / 90));
  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, ${C.navy} 0%, ${C.deep} 55%, ${C.ink} 100%)` }}>
      {grid ? (
        <AbsoluteFill
          style={{
            opacity: 0.07,
            backgroundImage: `linear-gradient(${C.sky} 1px, transparent 1px), linear-gradient(90deg, ${C.sky} 1px, transparent 1px)`,
            backgroundSize: `${72 * u}px ${72 * u}px`,
            backgroundPosition: `${(-frame * 0.4 * u) % (72 * u)}px 0px`,
          }}
        />
      ) : null}
      <AbsoluteFill
        style={{
          opacity: 0.55 * glow,
          background: `radial-gradient(circle at ${gx}px ${gy}px, ${C.blue}66 0%, ${C.blue}22 ${22 * u}%, transparent 55%)`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Mirror a rect left↔right in an image `w` wide: the same framing on a right-to-left screen. */
export const mirrorRect = (r: Rect, w = 2880): Rect => ({ ...r, x: w - r.x - r.w });

/**
 * A window onto a screenshot (`src` is a resolved URL): shows `rect` (image px) of the image, animated from → to over p∈[0,1],
 * filling a w×h box. With `chrome`, a slim browser bar sits on top.
 */
export const Panel: React.FC<{
  src: string;
  img: { w: number; h: number };
  from: Rect;
  to?: Rect;
  p?: number;
  w: number;
  h: number;
  chrome?: boolean;
  radius?: number;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({ src, img, from, to, p = 0, w, h, chrome = false, radius, style, children }) => {
  const { u } = useLayout();
  const bar = chrome ? 44 * u : 0;
  const ch = h - bar;
  const r = to ? mixRect(from, to, p) : from;
  // Fit the rect into the box by width, keeping the box's aspect (centre the rect vertically).
  const s = w / r.w;
  const viewH = ch / s;
  const top = r.y + r.h / 2 - viewH / 2;
  const y0 = Math.max(0, Math.min(img.h - viewH, top));
  return (
    <div
      style={{
        position: 'absolute',
        width: w,
        height: h,
        borderRadius: radius ?? 22 * u,
        overflow: 'hidden',
        background: '#fff',
        boxShadow: `0 ${40 * u}px ${110 * u}px rgba(0,0,0,0.55), 0 0 0 ${1.5 * u}px rgba(255,255,255,0.10)`,
        ...style,
      }}
    >
      {chrome ? <BrowserBar h={bar} /> : null}
      <div style={{ position: 'absolute', left: 0, top: bar, width: w, height: ch, overflow: 'hidden' }}>
        <Img src={src} style={{ position: 'absolute', width: img.w * s, height: img.h * s, left: -r.x * s, top: -y0 * s }} />
        {children ? <Overlay s={s} x0={r.x} y0={y0}>{children}</Overlay> : null}
      </div>
    </div>
  );
};

/** Children of a Panel draw in image coordinates: wrap them so (x, y) in image px land in place. */
const OverlayCtx = React.createContext({ s: 1, x0: 0, y0: 0 });
const Overlay: React.FC<{ s: number; x0: number; y0: number; children: React.ReactNode }> = ({ s, x0, y0, children }) => (
  <OverlayCtx.Provider value={{ s, x0, y0 }}>{children}</OverlayCtx.Provider>
);
export const useImageSpace = () => {
  const { s, x0, y0 } = React.useContext(OverlayCtx);
  return { X: (x: number) => (x - x0) * s, Y: (y: number) => (y - y0) * s, S: (v: number) => v * s };
};

export const mixRect = (a: Rect, b: Rect, p: number): Rect => ({
  x: a.x + (b.x - a.x) * p,
  y: a.y + (b.y - a.y) * p,
  w: a.w + (b.w - a.w) * p,
  h: a.h + (b.h - a.h) * p,
});

/** CSS px box from the measured layout (1440×900 page) → image px of a 2× screenshot, with padding. */
export const box2x = (b: { x: number; y: number; w: number; h: number }, pad = 0): Rect => ({
  x: (b.x - pad) * 2,
  y: (b.y - pad) * 2,
  w: (b.w + pad * 2) * 2,
  h: (b.h + pad * 2) * 2,
});

const BrowserBar: React.FC<{ h: number }> = ({ h }) => {
  const { u } = useLayout();
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, right: 0, height: h, background: '#EEF1F6', display: 'flex', alignItems: 'center', gap: 9 * u, paddingLeft: 18 * u, borderBottom: '1px solid #DCE1EA' }}>
      {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => (
        <div key={c} style={{ width: 13 * u, height: 13 * u, borderRadius: 99, background: c }} />
      ))}
      <div style={{ marginLeft: 18 * u, height: h * 0.56, padding: `0 ${18 * u}px`, borderRadius: 99, background: '#fff', display: 'flex', alignItems: 'center', fontFamily: SANS, fontSize: 15 * u, color: '#5B6472', border: '1px solid #DCE1EA' }}>
        erp.ghassla.com
      </div>
    </div>
  );
};

/** A modern phone: black bezel, rounded screen, punch-hole camera. The screenshot fills the screen. */
export const Phone: React.FC<{ src: string; h: number; style?: React.CSSProperties; children?: React.ReactNode; screenStyle?: React.CSSProperties }> = ({
  src,
  h,
  style,
  children,
  screenStyle,
}) => {
  const w = h * 0.4612 + h * 0.034;
  const bez = h * 0.017;
  return (
    <div
      style={{
        position: 'absolute',
        width: w,
        height: h,
        borderRadius: w * 0.15,
        background: 'linear-gradient(145deg, #3a3f48, #0b0d11 40%, #1d2128)',
        padding: bez,
        boxShadow: `0 ${h * 0.04}px ${h * 0.09}px rgba(0,0,0,0.6), inset 0 0 0 ${h * 0.002}px rgba(255,255,255,0.25)`,
        ...style,
      }}
    >
      <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: w * 0.125, overflow: 'hidden', background: '#000', ...screenStyle }}>
        {src ? <Img src={src} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} /> : null}
        {children}
        <div style={{ position: 'absolute', top: h * 0.0075, left: '50%', width: h * 0.014, height: h * 0.014, marginLeft: -h * 0.007, borderRadius: 99, background: '#05070a', boxShadow: '0 0 0 1px rgba(255,255,255,0.08)' }} />
      </div>
    </div>
  );
};

/** Pointer with a click ripple at `click` (local frame). */
export const Cursor: React.FC<{ x: number; y: number; click?: number; size?: number; opacity?: number }> = ({ x, y, click, size = 46, opacity = 1 }) => {
  const frame = useCurrentFrame();
  const { u } = useLayout();
  const s = size * u;
  const down = click !== undefined ? interpolate(frame, [click - 2, click, click + 4], [1, 0.82, 1], CLAMP) : 1;
  const ring = click !== undefined ? tween(frame, click, click + 14, 0, 1) : 0;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 0, height: 0, opacity }}>
      {click !== undefined && frame >= click ? (
        <div
          style={{
            position: 'absolute',
            left: -s * 1.1 * ring,
            top: -s * 1.1 * ring,
            width: s * 2.2 * ring,
            height: s * 2.2 * ring,
            borderRadius: 999,
            border: `${3 * u}px solid ${C.blue}`,
            opacity: 1 - ring,
          }}
        />
      ) : null}
      <svg width={s} height={s} viewBox="0 0 24 24" style={{ position: 'absolute', left: -s * 0.12, top: -s * 0.06, scale: down, filter: `drop-shadow(0 ${3 * u}px ${6 * u}px rgba(0,0,0,0.45))` }}>
        <path d="M4 2 L4 19.5 L8.6 15.4 L11.6 22 L14.6 20.6 L11.7 14.2 L18 14 Z" fill="#fff" stroke="#111" strokeWidth={1.3} strokeLinejoin="round" />
      </svg>
    </div>
  );
};

/** A soft dark spot behind text over busy footage. */
export const Scrim: React.FC<{ y: number; h: number; opacity?: number }> = ({ y, h, opacity = 0.75 }) => (
  <div
    style={{
      position: 'absolute',
      left: '-10%',
      right: '-10%',
      top: y - h / 2,
      height: h,
      background: `radial-gradient(ellipse at center, rgba(3,8,20,${opacity}) 0%, rgba(3,8,20,${opacity * 0.6}) 40%, rgba(3,8,20,0) 72%)`,
      pointerEvents: 'none',
    }}
  />
);

/** Ease-in from below with a slight scale, for things entering a scene. */
export const enter = (frame: number, at: number, dist: number, dur = 14) => ({
  opacity: tween(frame, at, at + Math.min(6, dur), 0, 1),
  translate: `0px ${tween(frame, at, at + dur, dist, 0)}px`,
  scale: tween(frame, at, at + dur, 0.96, 1, OUT),
});
