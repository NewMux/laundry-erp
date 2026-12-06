import React from 'react';
import { Composition } from 'remotion';
import { Promo } from './Promo';
import { DURATION, FPS } from './timeline';
import './theme';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="PromoVertical" component={Promo} durationInFrames={DURATION} fps={FPS} width={1080} height={1920} />
    <Composition id="PromoWide" component={Promo} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />
  </>
);
