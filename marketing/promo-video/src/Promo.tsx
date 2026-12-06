import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Captions } from './components/Captions';
import { Grain, Vignette } from './components/kit';
import { Cta, Logo } from './scenes/Brand';
import { Fix, System, Title } from './scenes/Moves';
import { Calls, Counter, Machines, Missing, Notebook } from './scenes/Problem';
import { App, Board, Cash, Chat, Currency, Dashboard, Langs, Owner, Packages, Pos, Scan, Statement, Tags, Tap, Timer, Vat, Wallet } from './scenes/Product';
import { tween } from './theme';
import { type Lang, SceneContext, TIMELINES, TimelineContext, sec, type Scene } from './timeline';

const VIEWS: Record<string, React.FC> = {
  machines: Machines,
  counter: Counter,
  missing: Missing,
  calls: Calls,
  notebook: Notebook,
  fix: Fix,
  title1: () => <Title n="1" id="title1" bg="p-09-pick7.jpg" />,
  pos: Pos,
  tags: Tags,
  timer: Timer,
  scan: Scan,
  board: Board,
  title2: () => <Title n="2" id="title2" bg="d-order-ready.jpg" />,
  tap: Tap,
  chat: Chat,
  app: App,
  title3: () => <Title n="3" id="title3" bg="d-customer-wallet.jpg" />,
  wallet: Wallet,
  packages: Packages,
  statement: Statement,
  owner: Owner,
  dashboard: Dashboard,
  cash: Cash,
  vat: Vat,
  system: System,
  logo: Logo,
  langs: Langs,
  currency: Currency,
  cta: Cta,
};

/** Cuts that get a one-frame negative, like the reference edit's hard flashes. */
const INVERT_IN = new Set(['counter', 'notebook', 'fix', 'title1', 'title2', 'title3']);
const PROBLEM = new Set(['machines', 'counter', 'missing', 'calls', 'notebook']);

const Shot: React.FC<{ scene: Scene; children: React.ReactNode }> = ({ scene, children }) => {
  const frame = useCurrentFrame();
  const punch = tween(frame, 0, 8, 1.045, 1);
  const invert = INVERT_IN.has(scene.id) && frame < 2;
  return (
    <AbsoluteFill style={{ scale: punch, filter: invert ? 'invert(1)' : undefined, overflow: 'hidden' }}>
      {children}
    </AbsoluteFill>
  );
};

export const Promo: React.FC<{ lang?: Lang }> = ({ lang = 'en' }) => {
  const frame = useCurrentFrame();
  const tl = TIMELINES[lang];
  const t = frame / 30;
  const inProblem = tl.scenes.some((s) => PROBLEM.has(s.id) && t >= s.start && t < s.end);
  return (
    <TimelineContext.Provider value={tl}>
    <AbsoluteFill style={{ background: '#000' }}>
      {tl.scenes.map((s) => {
        const View = VIEWS[s.id];
        const from = sec(s.start);
        const len = Math.max(1, sec(s.end) - from);
        return (
          <Sequence key={s.id} from={from} durationInFrames={len} name={s.id}>
            <SceneContext.Provider value={s}>
              <Shot scene={s}>
                <View />
              </Shot>
            </SceneContext.Provider>
          </Sequence>
        );
      })}
      <Vignette strength={inProblem ? 0.7 : 0.45} />
      <Captions />
      <Grain opacity={inProblem ? 0.34 : 0.16} />
      <Audio src={staticFile(lang === 'en' ? 'audio/mix.wav' : `audio/mix-${lang}.wav`)} />
    </AbsoluteFill>
    </TimelineContext.Provider>
  );
};
