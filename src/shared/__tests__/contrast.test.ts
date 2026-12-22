import { describe, expect, it } from 'vitest';
import { BUILTIN_THEMES, BUILTIN_THEME_NAMES } from '../builtin-themes';
import { contrastRatio } from '../contrast';
import type { ColorTokenId } from '../themeModel';

// Pilnuje, że wbudowane motywy nie schodzą poniżej progu WCAG AA (4.5:1) dla
// wszystkich par treść/tło. Regresja: motyw `dark` miał primary-content/primary
// ≈ 4.13:1, a `secondaryContent` na `secondary` w dark/light ≈ 3.04:1.
const AA_NORMAL_TEXT = 4.5;

const CONTENT_PAIRS: ReadonlyArray<readonly [ColorTokenId, ColorTokenId]> = [
  ['baseContent', 'base100'],
  ['baseContent', 'base200'],
  ['baseContent', 'base300'],
  ['primaryContent', 'primary'],
  ['secondaryContent', 'secondary'],
  ['accentContent', 'accent'],
  ['neutralContent', 'neutral'],
  ['infoContent', 'info'],
  ['successContent', 'success'],
  ['warningContent', 'warning'],
  ['errorContent', 'error'],
  // `primaryText` jest kolorowanym tekstem/ikonami (`text-primary-text`) na powierzchniach
  // bazowych — inne niż wypełnienie `primary`. Musi przejść AA na wszystkich bazach.
  ['primaryText', 'base100'],
  ['primaryText', 'base200'],
  ['primaryText', 'base300']
];

describe.each(BUILTIN_THEME_NAMES)('%s theme — WCAG AA contrast', (name) => {
  it.each(CONTENT_PAIRS)('%s on %s ≥ 4.5:1', (fg, bg) => {
    const c = BUILTIN_THEMES[name].colors;
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
});

describe('contrastRatio', () => {
  it('returns 21 for black on white and 1 for identical colours', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#123456', '#123456')).toBeCloseTo(1, 5);
  });

  it('expands 3-digit shorthand', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
  });
});
