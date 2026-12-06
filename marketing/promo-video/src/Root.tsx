import React from 'react';
import { Composition, Folder } from 'remotion';
import { CUT_FRAMES, Cut } from './cut/Cut';
import { DOC_FRAMES, DocFilm, DocVertical } from './doc/Doc';
import { Promo } from './Promo';
import { FPS, TIMELINES } from './timeline';
import './theme';

export const RemotionRoot: React.FC = () => (
  <>
    <Folder name="English">
      <Composition id="PromoVertical" component={Promo} defaultProps={{ lang: 'en' as const }} durationInFrames={TIMELINES.en.durationInFrames} fps={FPS} width={1080} height={1920} />
      <Composition id="PromoWide" component={Promo} defaultProps={{ lang: 'en' as const }} durationInFrames={TIMELINES.en.durationInFrames} fps={FPS} width={1920} height={1080} />
    </Folder>
    <Folder name="Documentary">
      <Composition id="DocFilm" component={DocFilm} defaultProps={{ lang: 'en' as const }} durationInFrames={DOC_FRAMES} fps={FPS} width={1440} height={1080} />
      <Composition id="DocFilmAr" component={DocFilm} defaultProps={{ lang: 'ar' as const }} durationInFrames={DOC_FRAMES} fps={FPS} width={1440} height={1080} />
      <Composition id="DocVertical" component={DocVertical} defaultProps={{ lang: 'en' as const }} durationInFrames={DOC_FRAMES} fps={FPS} width={1080} height={1920} />
      <Composition id="DocVerticalAr" component={DocVertical} defaultProps={{ lang: 'ar' as const }} durationInFrames={DOC_FRAMES} fps={FPS} width={1080} height={1920} />
    </Folder>
    <Folder name="FastCut">
      <Composition id="CutVertical" component={Cut} defaultProps={{ lang: 'en' as const }} durationInFrames={CUT_FRAMES} fps={FPS} width={1080} height={1920} />
      <Composition id="CutVerticalAr" component={Cut} defaultProps={{ lang: 'ar' as const }} durationInFrames={CUT_FRAMES} fps={FPS} width={1080} height={1920} />
    </Folder>
    <Folder name="Arabic">
      <Composition id="PromoVerticalAr" component={Promo} defaultProps={{ lang: 'ar' as const }} durationInFrames={TIMELINES.ar.durationInFrames} fps={FPS} width={1080} height={1920} />
      <Composition id="PromoWideAr" component={Promo} defaultProps={{ lang: 'ar' as const }} durationInFrames={TIMELINES.ar.durationInFrames} fps={FPS} width={1920} height={1080} />
    </Folder>
  </>
);
