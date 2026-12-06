import { loadFont } from '@remotion/fonts';
import { Easing, interpolate, staticFile, useVideoConfig } from 'remotion';

/** Ghassla brand colours (brand guidelines: navy, blue, cyan). */
export const C = {
  navy: '#0B1F44',
  deep: '#06122B',
  ink: '#030814',
  blue: '#2F80FF',
  cyan: '#3EC8F0',
  sky: '#9CC2FF',
  white: '#F8FBFF',
  red: '#E5484D',
  green: '#1FB462',
  paper: '#F2EEE4',
};

export const SANS = 'ReadexLatin, ReadexArabic, system-ui, sans-serif';
export const SERIF = '"Instrument Serif", Georgia, serif';
export const HAND = 'Caveat, cursive';
/** Arabic: a classical Naskh for the emphasised words (the English cut's serif italic) and Ruqaa for handwriting. */
export const DISPLAY_AR = 'AmiriAr, ReadexArabic, serif';
export const HAND_AR = 'ArefRuqaa, Caveat, cursive';

const font = (family: string, file: string, weight: string, style = 'normal') =>
  loadFont({ family, url: staticFile(`fonts/${file}`), weight, style, display: 'block' });

for (const w of ['400', '500', '600', '700']) {
  font('ReadexLatin', `ReadexPro-latin-${w}.woff2`, w);
  font('ReadexArabic', `ReadexPro-arabic-${w}.woff2`, w);
}
font('Instrument Serif', 'InstrumentSerif-italic.woff2', '400', 'italic');
font('Instrument Serif', 'InstrumentSerif-normal.woff2', '400', 'normal');
font('Caveat', 'Caveat-variable.woff2', '400 700');
font('AmiriAr', 'Amiri-arabic-700.woff2', '700');
font('ArefRuqaa', 'ArefRuqaa-arabic-700.woff2', '700');

export const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);
export const BACK = Easing.bezier(0.34, 1.56, 0.64, 1);

/** interpolate() from a→b frames onto from→to, clamped, eased. */
export const tween = (f: number, a: number, b: number, from: number, to: number, easing = OUT) =>
  interpolate(f, [a, b], [from, to], { ...CLAMP, easing });

/** Layout units: u = 1 when the short side is 1080 px. */
export function useLayout() {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  const u = Math.min(width, height) / 1080;
  return { width, height, portrait, u };
}
