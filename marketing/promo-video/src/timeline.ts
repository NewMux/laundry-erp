import { createContext, useContext } from 'react';
import { staticFile, useCurrentFrame } from 'remotion';
import boxesAr from './boxes-ar.json';
import boxesEn from './boxes.json';
import shotsAr from './shots-ar.json';
import tlAr from './timeline-ar.json';
import tlEn from './timeline.json';

export type Lang = 'en' | 'ar';
export type Word = { i: number; text: string; start: number; end: number };
export type Scene = { id: string; start: number; end: number };
export type CaptionPage = { from: number; to: number; emph?: number[]; big?: boolean; start: number; end: number };
export type Box = { x: number; y: number; w: number; h: number };
type Mark = { i: number; start: number; end: number };

export type Timeline = {
  lang: Lang;
  fps: number;
  durationInFrames: number;
  words: Word[];
  scenes: Scene[];
  captions: CaptionPage[];
  titles: Record<string, [number, number]>;
  marks: Record<string, Mark>;
  boxes: Record<string, Box | null>;
};

export const TIMELINES: Record<Lang, Timeline> = {
  en: { ...(tlEn as unknown as Omit<Timeline, 'lang' | 'boxes'>), lang: 'en', boxes: boxesEn as Record<string, Box> },
  ar: { ...(tlAr as unknown as Omit<Timeline, 'lang' | 'boxes'>), lang: 'ar', boxes: boxesAr as Record<string, Box | null> },
};

export const FPS = 30;
/** Seconds → frames on the composition clock. */
export const sec = (s: number) => Math.round(s * FPS);

export const TimelineContext = createContext<Timeline>(TIMELINES.en);
export const useTimeline = () => useContext(TimelineContext);
export const SceneContext = createContext<Scene>(TIMELINES.en.scenes[0]);

const AR_SHOTS = new Set(shotsAr as string[]);

/**
 * Inside a scene: the local frame, the scene length, when word i starts, when a named mark starts
 * (local frames), the language, and the right screenshot for the language.
 */
export function useScene() {
  const scene = useContext(SceneContext);
  const tl = useTimeline();
  const frame = useCurrentFrame();
  const start = sec(scene.start);
  const dur = sec(scene.end) - start;
  const w = (i: number) => sec(tl.words[i].start) - start;
  const m = (name: string) => sec(tl.marks[name].start) - start;
  const mEnd = (name: string) => sec(tl.marks[name].end) - start;
  const ar = tl.lang === 'ar';
  /** A screenshot for this language: the Arabic film of it when there is one. `raw` skips the swap. */
  const shot = (name: string, raw = false) => staticFile(!raw && ar && AR_SHOTS.has(name) ? `shots/ar/${name}` : `shots/${name}`);
  return { frame, dur, w, m, mEnd, scene, tl, ar, shot, boxes: tl.boxes };
}
