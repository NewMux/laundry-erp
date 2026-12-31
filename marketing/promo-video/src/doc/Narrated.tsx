import { Audio } from '@remotion/media';
import React from 'react';
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Grain } from '../components/kit';
import { C } from '../theme';
import { type Lang, TIMELINES, TimelineContext } from '../timeline';
import cuesAr from './cues-ar.json';
import cuesEn from './cues-en.json';
import { type Shot, ShotView, type T2, type V, Words, clip, photo, r43, t, ui } from './Doc';

/**
 * The narrated documentary: the same film told by a narrator, with the cuts and the captions on his words.
 * scripts/doc_cues.py times it from the narration (src/doc/cues-<lang>.json): each shot starts two frames before its
 * cue word, and the captions show the words a phrase at a time as they are spoken, the way the reference does.
 */
type Cues = { lead: number; frames: Record<string, number>; speechEnd: number; total: number; groups: { text: string; from: number; to: number; serif: boolean; reveal: number[] }[] };
/** How long a chapter title holds before the narration's captions return. */
const CHAPTER_HOLD = 32;
const CUES: Record<Lang, Cues> = { en: cuesEn as Cues, ar: cuesAr as Cues };
export const narratedFrames = (lang: Lang) => CUES[lang].total;

type Look = { ink?: Shot['ink']; at?: Shot['at']; noText?: boolean };
type Piece = { v: V } & Look & { archive?: boolean; fx?: Shot['fx']; dim?: number };
type NShot = Look & { cue: string; v: V | Piece[]; chapter?: { n: string; title: T2 }; archive?: boolean; fx?: Shot['fx']; dim?: number };

const NSHOTS: NShot[] = [
  { cue: '_leader', v: clip('4421', 5.2, { grade: 'warm' }), archive: true },
  { cue: 'for', v: [{ v: photo('935532', 1024, 770, { zoom: [1.16, 1.04] }), archive: true, fx: ['flash'] }, { v: photo('812d9c', 1024, 747, { zoom: [1.04, 1.14], fx: 0.3 }), archive: true }] },
  { cue: 'laundries', v: photo('c44377', 1024, 830, { zoom: [1.12, 1.04] }), archive: true },
  { cue: 'paper', v: photo('9ca433', 1024, 810, { zoom: [1.1, 1.03] }), archive: true },
  { cue: 'memory', v: photo('c6d021', 1024, 827, { zoom: [1.12, 1.04] }), archive: true },
  { cue: 'trust', v: photo('721590', 1024, 690, { zoom: [1.04, 1.14], fx: 0.6 }), archive: true },
  { cue: 'worked', v: photo('722b7a', 1024, 824, { zoom: [1.1, 1.02] }), archive: true },
  { cue: 'until', v: clip('50998', 1.5, { grade: 'night' }), fx: ['flash'] },
  { cue: 'cities', v: clip('20211', 0.8, { grade: 'night' }) },
  { cue: 'grew', v: clip('28605', 0.5, { grade: 'night', zoom: [1, 1.1] }) },
  { cue: 'now', v: [{ v: clip('22179', 2, { grade: 'doc', zoom: [1.05, 1.15] }) }, { v: clip('20849', 3, { grade: 'doc', zoom: [1.1, 1.0] }) }] },
  { cue: 'tickets', v: clip('21333', 3, { grade: 'bw' }) },
  { cue: 'shirts', v: clip('23327', 2, { grade: 'doc' }) },
  { cue: 'missing', v: clip('20241', 6, { grade: 'doc' }) },
  { cue: 'phones', v: clip('100880', 3, { grade: 'warm' }) },
  { cue: 'ringing', v: [{ v: photo('d51f0e', 1024, 820, { zoom: [1.15, 1.05] }), archive: true }, { v: clip('100853', 3, { grade: 'doc' }) }] },
  { cue: 'debts', v: clip('22855', 4, { grade: 'doc' }) },
  { cue: 'notebook', v: clip('25595', 9.5, { grade: 'doc' }) },
  { cue: 'cash', v: clip('100879', 2, { grade: 'warm' }) },
  { cue: 'adds', v: clip('46980', 4, { grade: 'doc' }) },
  { cue: 'night', v: [{ v: clip('16139', 3, { grade: 'doc', zoom: [1.02, 1.12] }) }, { v: clip('45923', 2, { grade: 'doc', zoom: [1.04, 1.12] }) }] },
  { cue: 'question', v: clip('4135', 8, { grade: 'bw' }), fx: ['glitch'], ink: 'plate' },
  { cue: 'where', v: { k: 'black' } },
  { cue: 'this', v: { k: 'logo' }, fx: ['flash', 'glitch'], noText: true },
  // #1 The counter: the 1918 counter, then Ghassla's
  { cue: 'counter', v: photo('bb0752', 1024, 827, { zoom: [1.1, 1.04], grade: 'bw' }), chapter: { n: '#1', title: t('The counter', 'الكاونتر') }, archive: true, dim: 0.55, fx: ['flash'] },
  {
    cue: 'seven',
    ink: 'plate',
    v: [
      { v: ui('p-03-pick1.jpg', r43(380, 150, 1600), r43(420, 190, 1500)), ink: 'plate' },
      { v: ui('p-05-pick3.jpg', r43(420, 190, 1500), r43(450, 220, 1420)), ink: 'plate' },
      { v: ui('p-07-pick5.jpg', r43(450, 220, 1420), r43(480, 240, 1340)), ink: 'plate' },
      { v: ui('p-08-pick6.jpg', r43(480, 240, 1340), r43(500, 260, 1280)), ink: 'plate' },
      { v: ui('p-09-pick7.jpg', r43(1500, 40, 1380), r43(1560, 60, 1300)), ink: 'plate', at: 'bottom', fx: ['flash'] },
    ],
  },
  // #2 The tag
  { cue: 'each', v: clip('14967', 0.6, { grade: 'doc', zoom: [1.15, 1.08], fy: 0.4 }), chapter: { n: '#2', title: t('The tag', 'الملصق') }, dim: 0.5 },
  { cue: 'barcode', v: { k: 'strip', src: 'print-tags.jpg', w: 1208, h: 4232 }, ink: 'plate', at: 'bottom' },
  {
    cue: 'every',
    v: [
      { v: { k: 'phone', src: 'm-scan-1.jpg', bg: C.navy, tilt: -4 }, at: 'side' },
      { v: { k: 'phone', src: 'm-scan-2.jpg', bg: '#E9A23B', tilt: 3 }, at: 'side' },
      { v: { k: 'phone', src: 'm-scan-3.jpg', bg: C.green, tilt: -2 }, at: 'side', fx: ['flash'] },
    ],
  },
  { cue: 'nothing', v: ui('d-board.jpg', r43(380, 330, 1300), r43(1560, 330, 1300)), ink: 'plate' },
  // #3 The message
  {
    cue: 'moment',
    chapter: { n: '#3', title: t('The message', 'الرسالة') },
    v: [
      { v: clip('39780', 6, { grade: 'doc' }), dim: 0.5 },
      { v: ui('d-board.jpg', r43(1900, 330, 960), r43(1960, 360, 880)), ink: 'plate' },
    ],
  },
  { cue: 'message', v: { k: 'scene', id: 'chat', marks: { chatIn: 2, chatHlFrom: 12, chatHlTo: 20 } }, at: 'side' },
  { cue: 'driver', v: [{ v: { k: 'phone', src: 'app-live-03-track-04.jpg', bg: '#EDEAE3', tilt: -3 }, ink: 'dark', at: 'side' }, { v: clip('42039', 4, { grade: 'night' }) }] },
  { cue: 'live', v: clip('13253', 4, { grade: 'night' }) },
  { cue: 'nobody', v: clip('247', 8, { grade: 'doc', zoom: [1.05, 1.12] }) },
  // #4 The money
  { cue: 'money', v: clip('2861', 2, { grade: 'warm', zoom: [1.1, 1.0] }), chapter: { n: '#4', title: t('The money', 'المال') }, dim: 0.55, fx: ['flash'] },
  { cue: 'prepaid', v: { k: 'phone', src: 'app-en-05-wallet.jpg', bg: C.navy, tilt: -3 }, at: 'side' },
  { cue: 'packages', v: { k: 'scene', id: 'packages', span: 24 }, at: 'bottom' },
  { cue: 'statements', v: { k: 'scene', id: 'statement', seek: 8, span: 30 }, ink: 'plate', at: 'bottom' },
  { cue: 'vat', v: ui('d-report-vat.jpg', r43(700, 280, 1760), r43(1000, 360, 1300)), ink: 'dark', at: 'bottom' },
  { cue: 'closes', v: { k: 'stamp', src: 'd-cash-counted.jpg', from: r43(560, 140, 1800) }, ink: 'plate', at: 'bottom' },
  { cue: 'fils', v: [{ v: clip('47014', 1, { grade: 'doc' }) }, { v: ui('d-dashboard.jpg', r43(380, 520, 1500), r43(470, 700, 1000)), ink: 'dark', at: 'bottom' }] },
  // The Gulf
  { cue: 'arabic', v: ui('a-pos.jpg', r43(0, 0, 2400), r43(80, 60, 2200), { mirror: false, raw: true }), ink: 'plate', fx: ['flash'] },
  { cue: 'english', v: ui('p-09-pick7.jpg', r43(480, 0, 2400), r43(560, 60, 2200), { mirror: false, raw: true }), ink: 'plate' },
  { cue: 'six', noText: true, v: [0, 1, 2, 3, 4, 5].map((i): Piece => ({ v: { k: 'currency', i }, noText: true })) },
  { cue: 'system', v: { k: 'collage' } },
  { cue: 'gulf', v: clip('30971', 2, { grade: 'night', zoom: [1, 1.08] }) },
  { cue: 'ghassla', v: { k: 'logo' }, fx: ['flash', 'glitch'], noText: true },
  { cue: 'book', v: { k: 'cta' }, noText: true },
];

type Planned = { from: number; d: number; shot: Shot; look: Look };

/** The shots of one language, with their frames. */
function plan(lang: Lang): Planned[] {
  const c = CUES[lang];
  const starts = NSHOTS.map((s, i) => (s.cue === '_leader' ? 0 : i === 1 ? 15 : c.frames[s.cue]));
  const out: Planned[] = [];
  NSHOTS.forEach((s, i) => {
    const from = starts[i];
    const end = i + 1 < NSHOTS.length ? starts[i + 1] : c.total;
    const pieces: Piece[] = Array.isArray(s.v) ? s.v : [{ v: s.v }];
    pieces.forEach((p, j) => {
      const a = from + Math.floor(((end - from) * j) / pieces.length);
      const b = from + Math.floor(((end - from) * (j + 1)) / pieces.length);
      const noText = p.noText ?? s.noText ?? s.cue === '_leader';
      out.push({
        from: a,
        d: b - a,
        shot: {
          d: b - a,
          v: p.v,
          chapter: j === 0 ? s.chapter : undefined,
          chapterFor: j === 0 && s.chapter ? CHAPTER_HOLD : undefined,
          archive: p.archive ?? s.archive,
          fx: p.fx ?? (j === 0 ? s.fx : undefined),
          dim: p.dim ?? (j === 0 ? s.dim : undefined),
        },
        look: { ink: p.ink ?? s.ink, at: p.at ?? s.at, noText },
      });
    });
  });
  return out;
}

/** The narrator's words, a phrase at a time, styled for the picture under them. */
const Captions: React.FC<{ lang: Lang; shots: Planned[] }> = ({ lang, shots }) => {
  const frame = useCurrentFrame();
  const g = CUES[lang].groups.find((x) => frame >= x.from && frame < x.to);
  if (!g) return null;
  const s = shots.find((x) => frame >= x.from && frame < x.from + x.d);
  if (!s || s.look.noText) return null;
  const open = s.from + (s.shot.chapter ? CHAPTER_HOLD : 0);
  if (frame < open) return null;
  // a caption that would only show for a few frames in this shot is left out
  if (Math.min(g.to, s.from + s.d) - Math.max(g.from, open) < 6) return null;
  const age = frame - Math.max(g.from, open);
  const reveal = g.reveal.map((r) => r - (Math.max(g.from, open) - g.from));
  return <Words key={`${g.from}-${s.from}`} text={g.text} serif={g.serif} ar={lang === 'ar'} ink={s.look.ink} at={s.look.at} age={age} reveal={reveal} />;
};

export const NarratedFilm: React.FC<{ lang?: Lang; audio?: boolean }> = ({ lang = 'en', audio = true }) => {
  const frame = useCurrentFrame();
  const shots = React.useMemo(() => plan(lang), [lang]);
  const now = shots.find((x) => frame >= x.from && frame < x.from + x.d);
  const archiveNow = !!now?.shot.archive;
  return (
    <TimelineContext.Provider value={TIMELINES[lang]}>
      <AbsoluteFill style={{ background: '#000' }}>
        {shots.map((p, k) => (
          <Sequence key={k} from={p.from} durationInFrames={p.d} name={`${k} ${p.shot.v.k}`}>
            <ShotView shot={p.shot} from={p.from} />
          </Sequence>
        ))}
        <Captions lang={lang} shots={shots} />
        <AbsoluteFill style={{ pointerEvents: 'none', background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 50%, rgba(0,0,0,${archiveNow ? 0.7 : 0.42}) 100%)` }} />
        <Grain opacity={archiveNow ? 0.32 : 0.16} />
        {audio ? <Audio src={staticFile(`doc/audio/narrated-${lang}.wav`)} /> : null}
      </AbsoluteFill>
    </TimelineContext.Provider>
  );
};

