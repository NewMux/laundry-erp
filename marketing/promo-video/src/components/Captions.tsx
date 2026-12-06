import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, SANS, SERIF, tween, useLayout } from '../theme';
import { CAPTIONS, FPS, SCENES, WORDS, sec } from '../timeline';

/** Where captions sit in each scene: y as a fraction of the frame height (portrait / landscape). */
const PLACE: Record<string, { p: number; l: number; hide?: boolean; scrim?: number }> = {
  machines: { p: 0.5, l: 0.5 },
  counter: { p: 0.5, l: 0.5, scrim: 0.55 },
  missing: { p: 0.72, l: 0.8 },
  calls: { p: 0.84, l: 0.86 },
  notebook: { p: 0.5, l: 0.5, scrim: 0.5 },
  fix: { p: 0.33, l: 0.3 },
  title1: { p: 0.5, l: 0.5, hide: true },
  title2: { p: 0.5, l: 0.5, hide: true },
  title3: { p: 0.5, l: 0.5, hide: true },
  logo: { p: 0.5, l: 0.5, hide: true },
  cta: { p: 0.5, l: 0.5, hide: true },
  system: { p: 0.2, l: 0.17 },
  langs: { p: 0.86, l: 0.88 },
  tags: { p: 0.15, l: 0.13, scrim: 0.6 },
  currency: { p: 0.2, l: 0.17 },
};
const DEFAULT = { p: 0.84, l: 0.87, scrim: 0.7 };

function sceneAt(t: number) {
  let id = SCENES[0].id;
  for (const s of SCENES) if (t >= s.start - 1e-6) id = s.id;
  return id;
}

export const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  const { u, portrait, height, width } = useLayout();
  const t = frame / FPS;
  const id = sceneAt(t);
  const place = { ...DEFAULT, ...(PLACE[id] ?? {}) };
  if (place.hide) return null;

  // The page on screen: from its first word until the next page starts (or a beat after its last word).
  let page = null as (typeof CAPTIONS)[number] | null;
  for (let k = 0; k < CAPTIONS.length; k++) {
    const c = CAPTIONS[k];
    const next = CAPTIONS[k + 1];
    const until = Math.min(next ? next.start : Infinity, c.end + 0.55);
    if (t >= c.start - 0.02 && t < until) page = c;
  }
  if (!page) return null;

  const base = (portrait ? 70 : 62) * u * (page.big ? 1.75 : 1);
  const y = height * (portrait ? place.p : place.l);
  const items: React.ReactNode[] = [];
  for (let i = page.from; i <= page.to; i++) {
    const w = WORDS[i];
    if (w.text === '—') continue;
    const at = sec(w.start);
    if (frame < at - 1) continue;
    const emph = page.emph?.includes(i);
    const p = tween(frame, at - 1, at + 3, 0, 1);
    items.push(
      <span
        key={i}
        style={{
          display: 'inline-block',
          margin: `0 ${0.13 * base}px`,
          opacity: p,
          translate: `0px ${(1 - p) * 0.22 * base}px`,
          filter: p < 1 ? `blur(${(1 - p) * 6 * u}px)` : undefined,
          fontFamily: emph ? SERIF : SANS,
          fontStyle: emph ? 'italic' : 'normal',
          fontWeight: emph ? 400 : 600,
          fontSize: emph ? base * 1.34 : base,
          letterSpacing: emph ? '0em' : '-0.02em',
          lineHeight: 1.08,
          color: C.white,
          textShadow: emph
            ? `0 0 ${26 * u}px rgba(62,200,240,0.35), 0 ${3 * u}px ${18 * u}px rgba(0,0,0,0.6)`
            : `0 ${3 * u}px ${18 * u}px rgba(0,0,0,0.65), 0 0 ${2 * u}px rgba(0,0,0,0.5)`,
        }}
      >
        {w.text.replace('…', '…')}
      </span>,
    );
  }
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {place.scrim ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: y - base * 1.6,
            height: base * 3.2,
            background: `radial-gradient(ellipse ${width * 0.55}px ${base * 1.6}px at center, rgba(3,8,20,${place.scrim}) 0%, rgba(3,8,20,${place.scrim * 0.5}) 55%, rgba(3,8,20,0) 100%)`,
          }}
        />
      ) : null}
      <div
        style={{
          position: 'absolute',
          left: width * 0.07,
          right: width * 0.07,
          top: y,
          translate: '0 -50%',
          textAlign: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'baseline',
        }}
      >
        {items}
      </div>
    </AbsoluteFill>
  );
};
