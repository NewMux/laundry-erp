import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, useVideoConfig } from 'remotion';
import { Cursor, NavyBg, Panel, Phone, type Rect, box2x, mirrorRect, useImageSpace } from '../components/kit';
import { STR } from '../i18n';
import { BACK, C, CLAMP, DISPLAY_AR, IN_OUT, OUT, SANS, SERIF, tween, useLayout } from '../theme';
import { type Box, useScene } from '../timeline';

const DESK = { w: 2880, h: 1800 };
const FULL: Rect = { x: 0, y: 0, w: 2880, h: 1800 };
const centre = (b: { x: number; y: number; w: number; h: number }) => ({ x: (b.x + b.w / 2) * 2, y: (b.y + b.h / 2) * 2 });

/** Standard spots for a desktop panel and a phone, per orientation. */
function useStage() {
  const { width, height, u, portrait } = useLayout();
  const pw = portrait ? width * 0.92 : width * 0.62;
  const panelTop = portrait ? height * 0.1 : height * 0.05;
  const phoneH = portrait ? height * 0.64 : height * 0.8;
  const phoneTop = portrait ? height * 0.085 : height * 0.06;
  return { width, height, u, portrait, pw, panelTop, phoneH, phoneTop };
}

/** Framing and measured positions for the scene's language (Arabic screens are mirrored). */
function useView() {
  const { ar, boxes, tl } = useScene();
  const V = (r: Rect) => (ar ? mirrorRect(r) : r);
  const bx = (k: string) => boxes[k] as Box;
  return { V, bx, ar, T: STR[tl.lang] };
}

const rise = (frame: number, fps: number, at = 0) => spring({ frame: frame - at, fps, config: { damping: 16, stiffness: 120, mass: 0.9 } });

// ── "Seven shirts in." ─────────────────────────────────────────────────────────
export const Pos: React.FC = () => {
  const { frame, m, mEnd, shot } = useScene();
  const { V, bx } = useView();
  const { fps } = useVideoConfig();
  const { width, u, portrait, pw, panelTop, height } = useStage();
  const a = m('tapsFrom');
  const b = mEnd('tapsTo');
  const taps = Array.from({ length: 7 }, (_, k) => Math.round(a + ((b - a) * k) / 7));
  const done = taps.filter((t) => frame >= t).length;
  const still = shot(done === 0 ? 'p-02-customer.jpg' : `p-0${2 + done}-pick${done}.jpg`);
  const targets = ['Thobe', 'Thobe', 'Thobe', 'Ghutra', 'Ghutra', 'Shirt', 'Trousers'].map((n) => centre(bx(`pos.${n}`)));
  const view: Rect = V(portrait ? { x: 472, y: 160, w: 1560, h: 1520 } : FULL);
  const ph = portrait ? pw * (view.h / view.w) : pw * 0.625 + 44 * u;
  const p = rise(frame, fps);
  // cursor: glide between tiles, land on each tap
  const k = Math.min(6, done);
  const prev = targets[Math.max(0, k - 1)];
  const next = targets[k];
  const seg0 = k === 0 ? 0 : taps[k - 1];
  const seg1 = taps[k];
  const q = frame >= taps[6] ? 1 : tween(frame, seg0 + 1, seg1, 0, 1, IN_OUT);
  const cx = prev.x + (next.x - prev.x) * q;
  const cy = prev.y + (next.y - prev.y) * q;
  return (
    <AbsoluteFill>
      <NavyBg />
      <Panel
        src={still}
        img={DESK}
        from={view}
        w={pw}
        h={ph}
        chrome={!portrait}
        style={{ left: (width - pw) / 2, top: panelTop + (portrait ? height * 0.04 : 0), translate: `0px ${(1 - p) * 80 * u}px`, scale: interpolate(p, [0, 1], [0.94, 1]) }}
      >
        <PanelCursor x={cx} y={cy} click={frame >= taps[0] ? taps[Math.max(0, done - 1)] : undefined} />
      </Panel>
    </AbsoluteFill>
  );
};

const PanelCursor: React.FC<{ x: number; y: number; click?: number }> = ({ x, y, click }) => {
  const { X, Y } = useImageSpace();
  return <Cursor x={X(x)} y={Y(y)} click={click} />;
};

// ── "Seven barcodes out." ──────────────────────────────────────────────────────
export const Tags: React.FC = () => {
  const { frame, dur, shot } = useScene();
  const { T, ar } = useView();
  const { width, height, u, portrait } = useLayout();
  const sw = (portrait ? 600 : 470) * u;
  const scale = sw / 1208;
  const stripH = 4232 * scale;
  const slotY = height * (portrait ? 0.8 : 0.84);
  const printed = interpolate(frame, [2, dur - 2], [0, stripH * 0.92], CLAMP);
  const bw = sw * 1.5;
  return (
    <AbsoluteFill>
      <NavyBg />
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% ${slotY / height * 100}%, rgba(62,200,240,0.18), transparent 45%)` }} />
      <div style={{ position: 'absolute', left: (width - sw) / 2, top: slotY - printed, width: sw, height: printed, overflow: 'hidden', boxShadow: `0 ${20 * u}px ${60 * u}px rgba(0,0,0,0.45)` }}>
        <Img src={shot('print-tags.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: sw, height: stripH }} />
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: (printed * ((frame * 3) % 100)) / 100,
            height: 6 * u,
            background: `linear-gradient(90deg, transparent, ${C.red}, transparent)`,
            opacity: 0.55,
            boxShadow: `0 0 ${18 * u}px ${C.red}`,
          }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          left: (width - bw) / 2,
          top: slotY - 18 * u,
          width: bw,
          height: height - slotY + 40 * u,
          borderRadius: `${40 * u}px ${40 * u}px 0 0`,
          background: 'linear-gradient(180deg, #2a3446 0%, #121826 60%)',
          boxShadow: `0 -${10 * u}px ${40 * u}px rgba(0,0,0,0.5), inset 0 ${2 * u}px 0 rgba(255,255,255,0.12)`,
        }}
      >
        <div style={{ position: 'absolute', left: (bw - sw * 1.08) / 2, top: 10 * u, width: sw * 1.08, height: 16 * u, borderRadius: 99, background: '#05070b' }} />
        <div style={{ position: 'absolute', right: 40 * u, top: 60 * u, width: 18 * u, height: 18 * u, borderRadius: 99, background: C.green, boxShadow: `0 0 ${16 * u}px ${C.green}` }} />
        <div style={{ position: 'absolute', left: 40 * u, top: 52 * u, fontFamily: SANS, fontSize: (ar ? 28 : 24) * u, letterSpacing: ar ? 0 : '0.2em', color: 'rgba(255,255,255,0.45)' }}>{T.printer}</div>
      </div>
    </AbsoluteFill>
  );
};

// ── "In under a minute." ───────────────────────────────────────────────────────
export const Timer: React.FC = () => {
  const { frame, mEnd } = useScene();
  const { T, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const d = (portrait ? 660 : 560) * u;
  const cx = width / 2;
  const cy = height * (portrait ? 0.42 : 0.44);
  const end = mEnd('timerDone') - 3;
  const sweep = tween(frame, 0, end, 0, 0.72, Easing2);
  const ok = frame >= end;
  const pop = spring({ frame: frame - end, fps, config: { damping: 10, stiffness: 180 } });
  const r = d / 2 - 22 * u;
  const circ = 2 * Math.PI * r;
  return (
    <AbsoluteFill>
      <NavyBg glow={1.2} />
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        {Array.from({ length: 60 }, (_, k) => {
          const a = (k / 60) * Math.PI * 2 - Math.PI / 2;
          const long = k % 5 === 0;
          const r1 = d / 2 + 18 * u;
          const r2 = r1 + (long ? 34 : 16) * u;
          const on = k / 60 <= sweep;
          return <line key={k} x1={cx + r1 * Math.cos(a)} y1={cy + r1 * Math.sin(a)} x2={cx + r2 * Math.cos(a)} y2={cy + r2 * Math.sin(a)} stroke={on ? C.cyan : 'rgba(255,255,255,0.25)'} strokeWidth={(long ? 6 : 3) * u} strokeLinecap="round" />;
        })}
        <circle cx={cx} cy={cy} r={r} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.12)" strokeWidth={30 * u} />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="url(#tg)" strokeWidth={30 * u} strokeLinecap="round" strokeDasharray={`${circ * sweep} ${circ}`} transform={`rotate(-90 ${cx} ${cy})`} />
        <defs>
          <linearGradient id="tg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={C.cyan} />
            <stop offset="100%" stopColor={C.blue} />
          </linearGradient>
        </defs>
      </svg>
      <div style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: SANS, color: C.white }}>
        {ok ? (
          <svg width={d * 0.36} height={d * 0.36} viewBox="0 0 24 24" style={{ scale: interpolate(pop, [0, 1], [0.3, 1]) }}>
            <circle cx="12" cy="12" r="11" fill={C.green} />
            <path d="M6.5 12.5 l3.6 3.6 l7.4 -8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <div style={{ fontSize: d * 0.1, letterSpacing: ar ? 0 : '0.16em', opacity: 0.7, direction: ar ? 'rtl' : 'ltr' }}>{T.timerOrder}</div>
        )}
        <div style={{ marginTop: d * 0.04, fontSize: d * 0.068, opacity: 0.85, direction: ar ? 'rtl' : 'ltr' }}>{T.timerLine}</div>
      </div>
    </AbsoluteFill>
  );
};
const Easing2 = (t: number) => 1 - Math.pow(1 - t, 2.2);

// ── "Every scan moves the order forward —" ──────────────────────────────────────
export const Scan: React.FC = () => {
  const { frame, m, shot } = useScene();
  const { T, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, phoneH, phoneTop } = useStage();
  const steps = [m('scan1'), m('scan2'), m('scan3')];
  const n = steps.filter((s) => frame >= s).length;
  const still = shot(`m-scan-${n}.jpg`);
  const p = rise(frame, fps);
  const ph = phoneH;
  const pwid = ph * 0.495;
  const left = portrait ? (width - pwid) / 2 : ar ? width * 0.76 - pwid / 2 : width * 0.24 - pwid / 2;
  const nextAt = steps[Math.min(n, 2)];
  const laser = n < 3 ? tween(frame, nextAt - 9, nextAt, 0, 1) : 0;
  const labels = T.steps;
  const colors = ['#64748b', '#0284c7', '#f59e0b', C.green];
  return (
    <AbsoluteFill>
      <NavyBg />
      <Phone src={still} h={ph} style={{ left, top: phoneTop + (1 - p) * 120 * u }}>
        {laser > 0 && laser < 1 ? (
          <div
            style={{
              position: 'absolute',
              left: '6%',
              right: '6%',
              top: `${25 + laser * 30}%`,
              height: 5 * u,
              background: C.red,
              boxShadow: `0 0 ${20 * u}px ${C.red}, 0 0 ${6 * u}px ${C.red}`,
              opacity: 0.9,
            }}
          />
        ) : null}
      </Phone>
      {!portrait ? (
        <div style={{ position: 'absolute', [ar ? 'right' : 'left']: width * 0.46, top: height * 0.2, display: 'flex', flexDirection: 'column', gap: 34 * u, direction: ar ? 'rtl' : 'ltr' } as React.CSSProperties}>
          {labels.map((l, k) => {
            const on = k <= n;
            const at = k === 0 ? 0 : steps[k - 1];
            const glow = k === n ? tween(frame, at, at + 8, 1, 0) : 0;
            return (
              <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 28 * u, opacity: on ? 1 : 0.35 }}>
                <div style={{ width: 54 * u, height: 54 * u, borderRadius: 99, background: on ? colors[k] : 'transparent', border: `${4 * u}px solid ${on ? colors[k] : 'rgba(255,255,255,0.4)'}`, boxShadow: `0 0 ${40 * u * glow}px ${colors[k]}`, scale: 1 + glow * 0.25 }} />
                <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 64 * u, color: C.white }}>{l}</div>
              </div>
            );
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ── "so nothing gets lost." ────────────────────────────────────────────────────
export const Board: React.FC = () => {
  const { frame, dur, m, shot } = useScene();
  const { V, bx } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, pw, panelTop } = useStage();
  const from: Rect = V(portrait ? { x: 470, y: 120, w: 1250, h: 1480 } : { x: 200, y: 60, w: 2680, h: 1675 });
  const to: Rect = V(portrait ? { x: 1590, y: 120, w: 1250, h: 1480 } : { x: 1450, y: 180, w: 1430, h: 894 });
  const ph = portrait ? pw * (from.h / from.w) : pw * 0.625;
  const pan = tween(frame, 4, dur - 4, 0, 1, IN_OUT);
  const ready = centre(bx('board.ready'));
  const glow = tween(frame, m('boardGlow') - 3, m('boardGlow') + 10, 0, 1);
  const p = rise(frame, fps);
  return (
    <AbsoluteFill>
      <NavyBg />
      <Panel src={shot('d-board.jpg')} img={DESK} from={from} to={to} p={pan} w={pw} h={ph} style={{ left: (width - pw) / 2, top: panelTop + (portrait ? height * 0.03 : 0), scale: interpolate(p, [0, 1], [0.94, 1]) }}>
        <ReadyGlow x={ready.x} y={ready.y} glow={glow} />
      </Panel>
      <div style={{ display: 'none' }}>{u}</div>
    </AbsoluteFill>
  );
};
const ReadyGlow: React.FC<{ x: number; y: number; glow: number }> = ({ x, y, glow }) => {
  const { X, Y, S } = useImageSpace();
  if (glow <= 0) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: X(x - 260),
        top: Y(y - 40),
        width: S(520),
        height: S(1500),
        borderRadius: S(24),
        border: `${S(8)}px solid ${C.green}`,
        boxShadow: `0 0 ${S(60) * glow}px ${C.green}`,
        opacity: glow,
      }}
    />
  );
};

// ── "One tap, and the customer gets it" ─────────────────────────────────────────
export const Tap: React.FC = () => {
  const { frame, m, shot } = useScene();
  const { V, bx, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, pw, panelTop } = useStage();
  const view: Rect = V(portrait ? { x: 520, y: 170, w: 1100, h: 820 } : FULL);
  const view2: Rect = V(portrait ? { x: 1000, y: 170, w: 1100, h: 820 } : FULL);
  const ph = portrait ? pw * (view.h / view.w) : pw * 0.625 + 44 * u;
  const btn = centre(bx('order.whatsappReady'));
  const click = m('tapClick');
  const pan = tween(frame, 2, click - 2, 0, 1, IN_OUT);
  const q = tween(frame, 0, click, 0, 1, IN_OUT);
  const start = { x: btn.x + (ar ? -700 : 700), y: btn.y + 900 };
  const cx = start.x + (btn.x - start.x) * q;
  const cy = start.y + (btn.y - start.y) * q;
  const p = rise(frame, fps);
  return (
    <AbsoluteFill>
      <NavyBg />
      <Panel src={shot('d-order-ready.jpg')} img={DESK} from={view} to={view2} p={pan} w={pw} h={ph} chrome={!portrait} style={{ left: (width - pw) / 2, top: panelTop + (portrait ? height * 0.1 : 0), translate: `0px ${(1 - p) * 60 * u}px`, scale: interpolate(p, [0, 1], [0.94, 1]) }}>
        <ButtonPulse b={bx('order.whatsappReady')} at={click} />
        <PanelCursor x={cx} y={cy} click={click} />
      </Panel>
    </AbsoluteFill>
  );
};
const ButtonPulse: React.FC<{ b: { x: number; y: number; w: number; h: number }; at: number }> = ({ b, at }) => {
  const { frame } = useScene();
  const { X, Y, S } = useImageSpace();
  if (frame < at) return null;
  const k = tween(frame, at, at + 16, 0, 1);
  const pad = 10 + 30 * k;
  return (
    <div
      style={{
        position: 'absolute',
        left: X(b.x * 2 - pad),
        top: Y(b.y * 2 - pad),
        width: S(b.w * 2 + pad * 2),
        height: S(b.h * 2 + pad * 2),
        borderRadius: S(24 + pad),
        border: `${S(6)}px solid ${C.green}`,
        opacity: 1 - k,
      }}
    />
  );
};

// ── "on WhatsApp: your order is ready." ────────────────────────────────────────
export const Chat: React.FC = () => {
  const { frame, m } = useScene();
  const { T, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, u, portrait, phoneH, phoneTop } = useStage();
  const ph = phoneH;
  const pwid = ph * 0.495;
  const drop = spring({ frame: frame - (m('chatIn') - 2), fps, config: { damping: 15, stiffness: 160 } });
  const hl = tween(frame, m('chatHlFrom'), m('chatHlTo') + 4, 0, 1);
  const f = ph / 1000;
  return (
    <AbsoluteFill>
      <NavyBg />
      <Phone src="" h={ph} style={{ left: (width - pwid) / 2, top: phoneTop }} screenStyle={{ background: `radial-gradient(circle at 30% 20%, #3b6fd1 0%, #143066 45%, #050d1f 100%)` }}>
        <div style={{ position: 'absolute', top: 120 * f, left: 0, right: 0, textAlign: 'center', fontFamily: SANS, color: '#fff' }}>
          <div style={{ fontSize: 30 * f, opacity: 0.85 }}>{T.lockDate}</div>
          <div style={{ fontSize: 150 * f, fontWeight: 500, lineHeight: 1.05, letterSpacing: '-0.02em' }}>1:14</div>
        </div>
        <div
          style={{
            position: 'absolute',
            left: 22 * f,
            right: 22 * f,
            top: 380 * f,
            borderRadius: 34 * f,
            padding: `${22 * f}px ${24 * f}px`,
            background: 'rgba(245,247,250,0.88)',
            boxShadow: `0 ${12 * f}px ${40 * f}px rgba(0,0,0,0.35)`,
            fontFamily: SANS,
            color: '#111',
            opacity: Math.min(1, drop * 1.6),
            translate: `0px ${(1 - drop) * -160 * f}px`,
            scale: interpolate(drop, [0, 1], [0.92, 1]),
            direction: ar ? 'rtl' : 'ltr',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 * f, marginBottom: 10 * f }}>
            <div style={{ width: 44 * f, height: 44 * f, borderRadius: 11 * f, background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width={28 * f} height={28 * f} viewBox="0 0 24 24">
                <path d="M4 5 h16 a2 2 0 0 1 2 2 v9 a2 2 0 0 1 -2 2 h-9 l-5 4 v-4 h-2 a2 2 0 0 1 -2 -2 v-9 a2 2 0 0 1 2 -2 z" fill="#fff" />
              </svg>
            </div>
            <div style={{ fontSize: 24 * f, letterSpacing: ar ? 0 : '0.06em', color: '#555', textTransform: 'uppercase' }}>{T.chatApp}</div>
            <div style={{ marginInlineStart: 'auto', fontSize: 22 * f, color: '#777' }}>{T.chatNow}</div>
          </div>
          <div style={{ fontSize: 30 * f, fontWeight: 600 }}>Pearl Fresh Laundry</div>
          <div style={{ fontSize: 27 * f, lineHeight: 1.32, color: '#222', marginTop: 4 * f }}>
            {T.chatText[0]}
            <span style={{ background: `rgba(31,180,98,${0.28 * hl})`, borderRadius: 6 * f, padding: `0 ${4 * f}px`, fontWeight: hl > 0.5 ? 600 : 400 }}>{T.chatText[1]}</span>
            {T.chatText[2]}
          </div>
        </div>
      </Phone>
      <div style={{ display: 'none' }}>{u}{String(portrait)}</div>
    </AbsoluteFill>
  );
};

// ── "Or they track it live, in the Ghassla app." ─────────────────────────────────
export const App: React.FC = () => {
  const { frame, m, shot } = useScene();
  const { T, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, phoneH, phoneTop } = useStage();
  const switches = [m('app1'), m('app2'), m('app3')];
  const shots = ['app-live-02-placed.jpg', 'app-live-03-track-02.jpg', 'app-live-03-track-04.jpg', 'app-live-03-track-06.jpg'].map((n) => shot(n));
  const n = switches.filter((s) => frame >= s).length;
  const ph = phoneH;
  const pwid = ph * 0.495;
  const p = rise(frame, fps);
  const left = portrait ? (width - pwid) / 2 : width / 2 - pwid - 30 * u;
  const flash = n > 0 ? tween(frame, switches[n - 1], switches[n - 1] + 6, 0.5, 0) : 0;
  const live = (Math.sin(frame / 4) + 1) / 2;
  return (
    <AbsoluteFill>
      <NavyBg />
      {!portrait ? <Phone src={shot('app-en-02-home.jpg')} h={ph} style={{ left: width / 2 + 30 * u, top: phoneTop + (1 - p) * 120 * u, rotate: '3deg' }} /> : null}
      <Phone src={shots[n]} h={ph} style={{ left, top: phoneTop + (1 - p) * 120 * u, rotate: portrait ? '0deg' : '-3deg' }}>
        <AbsoluteFill style={{ background: C.blue, opacity: flash * 0.25 }} />
      </Phone>
      <div
        style={{
          position: 'absolute',
          left: portrait ? width / 2 + pwid / 2 - 120 * u : left + pwid - 110 * u,
          top: phoneTop - 26 * u,
          padding: `${10 * u}px ${22 * u}px`,
          borderRadius: 99,
          background: C.red,
          color: '#fff',
          fontFamily: SANS,
          fontWeight: 700,
          fontSize: 30 * u,
          letterSpacing: ar ? 0 : '0.12em',
          display: 'flex',
          alignItems: 'center',
          gap: 12 * u,
          boxShadow: `0 ${8 * u}px ${30 * u}px rgba(229,72,77,0.45)`,
          opacity: tween(frame, m('app2') - 4, m('app2') + 2, 0, 1),
          scale: tween(frame, m('app2') - 4, m('app2') + 6, 1.4, 1, BACK),
        }}
      >
        <div style={{ width: 14 * u, height: 14 * u, borderRadius: 99, background: '#fff', opacity: 0.4 + 0.6 * live }} />
        {T.live}
      </div>
      <div style={{ display: 'none' }}>{height}</div>
    </AbsoluteFill>
  );
};

// ── "Prepaid balances." ────────────────────────────────────────────────────────
export const Wallet: React.FC = () => {
  const { frame, shot } = useScene();
  const { bx } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, phoneH, phoneTop } = useStage();
  const ph = phoneH;
  const pwid = ph * 0.495;
  const p = rise(frame, fps);
  const chip = spring({ frame: frame - 8, fps, config: { damping: 12, stiffness: 150 } });
  const cw = (portrait ? 620 : 600) * u;
  const card = box2x(bx('packages.first'), 4);
  return (
    <AbsoluteFill>
      <NavyBg />
      <Phone src={shot('app-en-05-wallet.jpg')} h={ph} style={{ left: portrait ? (width - pwid) / 2 - 90 * u : width * 0.3 - pwid / 2, top: phoneTop + (1 - p) * 120 * u, rotate: '-3deg' }} />
      <Panel
        src={shot('d-packages.jpg')}
        img={DESK}
        from={card}
        w={cw}
        h={cw * (card.h / card.w)}
        radius={26 * u}
        style={{
          left: portrait ? width - cw - 40 * u : width * 0.52,
          top: portrait ? height * 0.5 : height * 0.36,
          opacity: Math.min(1, chip * 1.5),
          scale: interpolate(chip, [0, 1], [0.6, 1]),
          rotate: '4deg',
        }}
      />
    </AbsoluteFill>
  );
};

// ── "Packages." ────────────────────────────────────────────────────────────────
export const Packages: React.FC = () => {
  const { frame, dur, shot } = useScene();
  const { V } = useView();
  const { width, height, u, portrait, pw } = useStage();
  const from: Rect = V(portrait ? { x: 970, y: 330, w: 1000, h: 640 } : { x: 960, y: 320, w: 1720, h: 720 });
  const to: Rect = V(portrait ? { x: 990, y: 340, w: 900, h: 576 } : { x: 1000, y: 340, w: 1500, h: 620 });
  const ph = pw * (from.h / from.w);
  const m = tween(frame, 0, dur, 0, 1, OUT);
  return (
    <AbsoluteFill>
      <NavyBg />
      <Panel src={shot('d-packages.jpg')} img={DESK} from={from} to={to} p={m} w={pw} h={ph} style={{ left: (width - pw) / 2, top: height * (portrait ? 0.3 : 0.22), scale: tween(frame, 0, 6, 1.08, 1) }} />
      <div style={{ display: 'none' }}>{u}</div>
    </AbsoluteFill>
  );
};

// ── "Credit accounts with monthly statements." ──────────────────────────────────
export const Statement: React.FC = () => {
  const { frame, dur, shot } = useScene();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const dw = (portrait ? 880 : 760) * u;
  const dh = dw * (2342 / 1656);
  const p = spring({ frame, fps, config: { damping: 18, stiffness: 90 } });
  const zoom = tween(frame, 10, dur, 1, portrait ? 1.16 : 1.18, IN_OUT);
  return (
    <AbsoluteFill>
      <NavyBg />
      <AbsoluteFill style={{ perspective: 1800 * u }}>
        <div
          style={{
            position: 'absolute',
            left: width / 2 - dw / 2 - (portrait ? 80 : 220) * u,
            top: height * (portrait ? 0.16 : 0.12) + 40 * u,
            width: dw,
            height: dh,
            rotate: '-7deg',
            boxShadow: `0 ${30 * u}px ${80 * u}px rgba(0,0,0,0.5)`,
            translate: `0px ${(1 - p) * 300 * u}px`,
          }}
        >
          <Img src={shot('doc-invoice.jpg')} style={{ width: '100%', height: '100%' }} />
        </div>
        <div
          style={{
            position: 'absolute',
            left: width / 2 - dw / 2 + (portrait ? 40 : 120) * u,
            top: height * (portrait ? 0.12 : 0.06),
            width: dw,
            height: dh,
            transformOrigin: '50% 0%',
            rotate: '3deg',
            scale: zoom,
            boxShadow: `0 ${40 * u}px ${100 * u}px rgba(0,0,0,0.55)`,
            translate: `0px ${(1 - p) * 420 * u}px`,
            transform: `rotateX(${(1 - p) * 30}deg)`,
          }}
        >
          <Img src={shot('doc-statement.jpg')} style={{ width: '100%', height: '100%' }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ── "And the owner?" ───────────────────────────────────────────────────────────
export const Owner: React.FC = () => {
  const { frame, shot } = useScene();
  const { fps } = useVideoConfig();
  const { width, u, portrait, phoneH, phoneTop } = useStage();
  const p = spring({ frame, fps, config: { damping: 14, stiffness: 110 } });
  const pwid = phoneH * 0.495;
  return (
    <AbsoluteFill>
      <NavyBg glow={1.4} />
      <Phone src={shot('m-dashboard.jpg')} h={phoneH} style={{ left: (width - pwid) / 2, top: phoneTop + (1 - p) * 700 * u, rotate: `${(1 - p) * -14}deg` }} />
      <div style={{ display: 'none' }}>{String(portrait)}</div>
    </AbsoluteFill>
  );
};

// ── "Sees every dinar, from anywhere." ─────────────────────────────────────────
export const Dashboard: React.FC = () => {
  const { frame, m, dur, shot } = useScene();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, phoneH, phoneTop } = useStage();
  const out = tween(frame, m('dashOut') - 4, m('dashOut') + 12, 0, 1, IN_OUT);
  const pwid = phoneH * 0.495;
  const lw = portrait ? width * 0.94 : width * 0.62;
  const lh = lw * 0.625 + 44 * u;
  const p = spring({ frame: frame - (m('dashOut') - 4), fps, config: { damping: 16, stiffness: 120 } });
  const phoneScale = interpolate(out, [0, 1], [1, portrait ? 0.62 : 0.78]);
  const phoneX = interpolate(out, [0, 1], [(width - pwid) / 2, portrait ? width - pwid * 0.86 : width * 0.74 - pwid / 2]);
  const phoneY = interpolate(out, [0, 1], [phoneTop, portrait ? height * 0.36 : phoneTop + 40 * u]);
  return (
    <AbsoluteFill>
      <NavyBg glow={1.2} />
      {frame >= m('dashOut') - 4 ? (
        <Panel
          src={shot('d-dashboard.jpg')}
          img={DESK}
          from={FULL}
          w={lw}
          h={lh}
          chrome
          style={{ left: portrait ? (width - lw) / 2 : width * 0.08, top: portrait ? height * 0.12 : height * 0.12, opacity: Math.min(1, p * 1.4), scale: interpolate(p, [0, 1], [0.85, 1]) }}
        />
      ) : null}
      <Phone src={shot('m-dashboard-2.jpg')} h={phoneH} style={{ left: phoneX, top: phoneY, scale: phoneScale, transformOrigin: '0 0' }} />
      <div style={{ display: 'none' }}>{dur}</div>
    </AbsoluteFill>
  );
};

// ── "Cash closed every night." ─────────────────────────────────────────────────
export const Cash: React.FC = () => {
  const { frame, m, shot } = useScene();
  const { V, T, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, pw } = useStage();
  const view: Rect = V(portrait ? { x: 810, y: 290, w: 880, h: 880 } : { x: 800, y: 260, w: 1720, h: 920 });
  const ph = pw * (view.h / view.w);
  const top = height * (portrait ? 0.24 : 0.16);
  const stamp = spring({ frame: frame - m('cashStamp'), fps, config: { damping: 11, stiffness: 220, mass: 0.6 } });
  const p = rise(frame, fps);
  return (
    <AbsoluteFill>
      <NavyBg />
      <Panel src={shot('d-cash-counted.jpg')} img={DESK} from={view} w={pw} h={ph} style={{ left: (width - pw) / 2, top, scale: interpolate(p, [0, 1], [0.94, 1]) }} />
      {frame >= m('cashStamp') ? (
        <div
          style={{
            position: 'absolute',
            left: width / 2,
            top: top + ph / 2,
            translate: '-50% -50%',
            rotate: '-9deg',
            scale: interpolate(stamp, [0, 1], [2.4, 1]),
            opacity: Math.min(1, stamp * 2),
            padding: `${18 * u}px ${44 * u}px`,
            border: `${10 * u}px solid ${C.green}`,
            borderRadius: 22 * u,
            color: C.green,
            background: 'rgba(255,255,255,0.86)',
            fontFamily: SANS,
            fontWeight: 700,
            fontSize: (portrait ? (ar ? 84 : 92) : 100) * u,
            letterSpacing: ar ? 0 : '0.06em',
            direction: ar ? 'rtl' : 'ltr',
            display: 'flex',
            alignItems: 'center',
            gap: 22 * u,
            boxShadow: `0 ${16 * u}px ${50 * u}px rgba(0,0,0,0.35)`,
            whiteSpace: 'nowrap',
          }}
        >
          <svg width={86 * u} height={86 * u} viewBox="0 0 24 24">
            <rect x="4" y="10" width="16" height="11" rx="2.5" fill={C.green} />
            <path d="M8 10 V7 a4 4 0 0 1 8 0 V10" fill="none" stroke={C.green} strokeWidth="2.6" />
          </svg>
          {T.stamp}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ── "VAT ready to file." ───────────────────────────────────────────────────────
export const Vat: React.FC = () => {
  const { frame, m, shot } = useScene();
  const { V, bx, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait, pw } = useStage();
  const from: Rect = V(portrait ? { x: 1630, y: 200, w: 1240, h: 830 } : { x: 1080, y: 200, w: 1780, h: 860 });
  const to: Rect = V(portrait ? { x: 1650, y: 210, w: 1200, h: 803 } : { x: 1500, y: 220, w: 1360, h: 657 });
  const ph = pw * (from.h / from.w);
  const top = height * (portrait ? 0.2 : 0.16);
  const mv = tween(frame, 4, m('vatClick'), 0, 1, IN_OUT);
  const p = rise(frame, fps);
  const out = bx('vat.output');
  const pdf = centre(bx('vat.pdf'));
  const glow = tween(frame, m('vatGlow'), m('vatGlow') + 8, 0, 1);
  const cq = tween(frame, m('vatMove'), m('vatClick'), 0, 1, IN_OUT);
  const start = { x: pdf.x + (ar ? 500 : -500), y: pdf.y + 600 };
  return (
    <AbsoluteFill>
      <NavyBg />
      <Panel src={shot('d-report-vat.jpg')} img={DESK} from={from} to={to} p={mv} w={pw} h={ph} style={{ left: (width - pw) / 2, top, scale: interpolate(p, [0, 1], [0.94, 1]) }}>
        <BoxGlow b={out} glow={glow} />
        <PanelCursor x={start.x + (pdf.x - start.x) * cq} y={start.y + (pdf.y - start.y) * cq} click={m('vatClick')} />
      </Panel>
      <div style={{ display: 'none' }}>{u}</div>
    </AbsoluteFill>
  );
};
const BoxGlow: React.FC<{ b: { x: number; y: number; w: number; h: number }; glow: number }> = ({ b, glow }) => {
  const { X, Y, S } = useImageSpace();
  if (glow <= 0) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: X(b.x * 2 - 10),
        top: Y(b.y * 2 - 10),
        width: S(b.w * 2 + 20),
        height: S(b.h * 2 + 20),
        borderRadius: S(26),
        border: `${S(7)}px solid ${C.blue}`,
        boxShadow: `0 0 ${S(50) * glow}px ${C.blue}`,
        opacity: glow,
      }}
    />
  );
};

// ── "In Arabic and English." ───────────────────────────────────────────────────
export const Langs: React.FC = () => {
  const { frame, m, shot } = useScene();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const a = spring({ frame, fps, config: { damping: 15, stiffness: 130 } });
  const e = spring({ frame: frame - (m('langEn') - 3), fps, config: { damping: 15, stiffness: 130 } });
  const pw = portrait ? width * 0.9 : width * 0.45;
  const view: Rect = { x: 0, y: 0, w: 2880, h: 1800 };
  const ph = pw * 0.625;
  const pos = portrait
    ? [
        { left: (width - pw) / 2, top: height * 0.1 },
        { left: (width - pw) / 2, top: height * 0.1 + ph + 50 * u },
      ]
    : [
        { left: width * 0.035, top: height * 0.17 },
        { left: width * 0.515, top: height * 0.17 },
      ];
  const label = (txt: string, rtl: boolean) => (
    <div style={{ position: 'absolute', top: -60 * u, [rtl ? 'right' : 'left']: 0, fontFamily: rtl ? SANS : SERIF, fontStyle: rtl ? 'normal' : 'italic', fontSize: 52 * u, color: C.white, direction: rtl ? 'rtl' : 'ltr' } as React.CSSProperties}>
      {txt}
    </div>
  );
  return (
    <AbsoluteFill>
      <NavyBg />
      <div style={{ position: 'absolute', ...pos[0], width: pw, height: ph, translate: `0px ${(1 - a) * 80 * u}px`, scale: interpolate(a, [0, 1], [0.94, 1]) }}>
        <Panel src={shot('a-pos.jpg', true)} img={DESK} from={view} w={pw} h={ph} style={{ left: 0, top: 0 }} />
        {label('العربية', true)}
      </div>
      <div style={{ position: 'absolute', ...pos[1], width: pw, height: ph, opacity: Math.min(1, e * 1.5), translate: `0px ${(1 - e) * 80 * u}px` }}>
        <Panel src={shot('p-09-pick7.jpg', true)} img={DESK} from={view} w={pw} h={ph} style={{ left: 0, top: 0 }} />
        {label('English', false)}
      </div>
    </AbsoluteFill>
  );
};

// ── "In every Gulf currency." ──────────────────────────────────────────────────
const CURRENCIES = [
  ['BHD', 'د.ب', 'Bahrain'],
  ['SAR', 'ر.س', 'Saudi Arabia'],
  ['AED', 'د.إ', 'UAE'],
  ['KWD', 'د.ك', 'Kuwait'],
  ['QAR', 'ر.ق', 'Qatar'],
  ['OMR', 'ر.ع', 'Oman'],
] as const;

export const Currency: React.FC = () => {
  const { frame, m, mEnd } = useScene();
  const { T, ar } = useView();
  const { fps } = useVideoConfig();
  const { width, height, u, portrait } = useLayout();
  const cols = portrait ? 2 : 3;
  const tw = (portrait ? 420 : 470) * u;
  const th = (portrait ? 300 : 280) * u;
  const gap = 36 * u;
  const gw = cols * tw + (cols - 1) * gap;
  const rows = CURRENCIES.length / cols;
  const gh = rows * th + (rows - 1) * gap;
  const top0 = height * (portrait ? 0.62 : 0.6) - gh / 2;
  const a = m('curFrom');
  const b = mEnd('curTo');
  return (
    <AbsoluteFill>
      <NavyBg glow={1.2} />
      {CURRENCIES.map(([code, sym, country], k) => {
        const at = Math.round(a + ((b - a) * k) / 6);
        const p = spring({ frame: frame - at, fps, config: { damping: 13, stiffness: 170 } });
        const lit = frame >= at;
        const col = k % cols;
        const row = Math.floor(k / cols);
        return (
          <div
            key={code}
            style={{
              position: 'absolute',
              left: (width - gw) / 2 + col * (tw + gap),
              top: top0 + row * (th + gap),
              width: tw,
              height: th,
              borderRadius: 30 * u,
              background: lit ? 'linear-gradient(150deg, rgba(47,128,255,0.32), rgba(62,200,240,0.10))' : 'rgba(255,255,255,0.04)',
              border: `${2 * u}px solid ${lit ? 'rgba(62,200,240,0.6)' : 'rgba(255,255,255,0.1)'}`,
              boxShadow: lit ? `0 0 ${40 * u * (1 - p * 0.5)}px rgba(62,200,240,0.35)` : 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: SANS,
              color: C.white,
              opacity: lit ? 1 : 0.35,
              scale: lit ? interpolate(p, [0, 1], [1.12, 1]) : 1,
            }}
          >
            <div style={{ fontSize: 104 * u, fontWeight: 700, letterSpacing: '0.02em', lineHeight: 1 }}>{code}</div>
            <div style={{ display: 'flex', gap: 18 * u, alignItems: 'baseline', marginTop: 12 * u }}>
              <span style={{ fontSize: 44 * u, color: C.cyan, direction: 'rtl' }}>{sym}</span>
              <span style={{ fontSize: 32 * u, opacity: 0.75 }}>{ar ? T.countries[k] : country}</span>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
