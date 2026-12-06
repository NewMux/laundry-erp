import { createContext, useContext } from 'react';
import { useCurrentFrame } from 'remotion';
import timeline from './timeline.json';

export type Word = { i: number; text: string; start: number; end: number };
export type Scene = { id: string; start: number; end: number };
export type CaptionPage = { from: number; to: number; emph?: number[]; big?: boolean; start: number; end: number };

export const FPS = timeline.fps;
export const WORDS = timeline.words as Word[];
export const SCENES = timeline.scenes as Scene[];
export const CAPTIONS = timeline.captions as CaptionPage[];
export const DURATION = timeline.durationInFrames;

/** Seconds → frames on the composition clock. */
export const sec = (s: number) => Math.round(s * FPS);
export const sceneOf = (id: string) => SCENES.find((s) => s.id === id)!;

export const SceneContext = createContext<Scene>(SCENES[0]);

/** Inside a scene: the local frame, the scene length, and when word i starts (local frames). */
export function useScene() {
  const scene = useContext(SceneContext);
  const frame = useCurrentFrame();
  const start = sec(scene.start);
  const dur = sec(scene.end) - start;
  const w = (i: number) => sec(WORDS[i].start) - start;
  const wEnd = (i: number) => sec(WORDS[i].end) - start;
  return { frame, dur, w, wEnd, scene };
}
