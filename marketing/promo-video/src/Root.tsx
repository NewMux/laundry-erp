import React from 'react';
import { Composition, Folder } from 'remotion';
import { Promo } from './Promo';
import { FPS, TIMELINES } from './timeline';
import './theme';

export const RemotionRoot: React.FC = () => (
  <>
    <Folder name="English">
      <Composition id="PromoVertical" component={Promo} defaultProps={{ lang: 'en' as const }} durationInFrames={TIMELINES.en.durationInFrames} fps={FPS} width={1080} height={1920} />
      <Composition id="PromoWide" component={Promo} defaultProps={{ lang: 'en' as const }} durationInFrames={TIMELINES.en.durationInFrames} fps={FPS} width={1920} height={1080} />
    </Folder>
    <Folder name="Arabic">
      <Composition id="PromoVerticalAr" component={Promo} defaultProps={{ lang: 'ar' as const }} durationInFrames={TIMELINES.ar.durationInFrames} fps={FPS} width={1080} height={1920} />
      <Composition id="PromoWideAr" component={Promo} defaultProps={{ lang: 'ar' as const }} durationInFrames={TIMELINES.ar.durationInFrames} fps={FPS} width={1920} height={1080} />
    </Folder>
  </>
);
