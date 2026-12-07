import React from 'react';
import { Composition, Folder } from 'remotion';
import { CUT_FRAMES, Cut } from './cut/Cut';
import { DEMO_FPS, DEMO_FRAMES, DemoFilm } from './demo/Demo';
import { DOC_FRAMES, DocFilm, DocVertical } from './doc/Doc';
import { NarratedFilm, narratedFrames } from './doc/Narrated';
import { Promo } from './Promo';
import { FPS, TIMELINES } from './timeline';
import './theme';

export const RemotionRoot: React.FC = () => (
  <>
    <Folder name="English">
      <Composition id="PromoVertical" component={Promo} defaultProps={{ lang: 'en' as const }} durationInFrames={TIMELINES.en.durationInFrames} fps={FPS} width={1080} height={1920} />
      <Composition id="PromoWide" component={Promo} defaultProps={{ lang: 'en' as const }} durationInFrames={TIMELINES.en.durationInFrames} fps={FPS} width={1920} height={1080} />
    </Folder>
    <Folder name="Demo">
      <Composition id="DemoArabic" component={DemoFilm} defaultProps={{ audio: true }} durationInFrames={DEMO_FRAMES} fps={DEMO_FPS} width={1920} height={1080} />
    </Folder>
    <Folder name="Narrated">
      <Composition id="NarratedFilm" component={NarratedFilm} defaultProps={{ lang: 'en' as const }} durationInFrames={narratedFrames('en')} fps={FPS} width={1440} height={1080} />
      <Composition id="NarratedFilmAr" component={NarratedFilm} defaultProps={{ lang: 'ar' as const }} durationInFrames={narratedFrames('ar')} fps={FPS} width={1440} height={1080} />
      <Composition
        id="NarratedVertical"
        component={DocVertical}
        defaultProps={{ lang: 'en' as const, film: 'doc/narrated-film-en.mp4', audio: 'doc/audio/narrated-en.wav' }}
        durationInFrames={narratedFrames('en')}
        fps={FPS}
        width={1080}
        height={1920}
      />
      <Composition
        id="NarratedVerticalAr"
        component={DocVertical}
        defaultProps={{ lang: 'ar' as const, film: 'doc/narrated-film-ar.mp4', audio: 'doc/audio/narrated-ar.wav' }}
        durationInFrames={narratedFrames('ar')}
        fps={FPS}
        width={1080}
        height={1920}
      />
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
