import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Panel napisów ma logikę trudną do zamontowania bez @vue/test-utils, więc te kontrole
// strukturalne chronią okablowanie, którego nie widać w e2e bez sieci: scalone
// wyszukiwanie (OpenSubtitles + NapiProjekt + AnimeSub) i kierowanie pobrań do właściwego serwisu.

const PANEL = readFileSync(
  join(process.cwd(), 'src/renderer/src/components/player/SubtitlePanel.vue'),
  'utf8'
);
const SEARCH = readFileSync(
  join(process.cwd(), 'src/renderer/src/composables/useSubtitleSearch.ts'),
  'utf8'
);

describe('SubtitlePanel wiring', () => {
  it('queries all providers in parallel and tags each result with its source', () => {
    expect(SEARCH).toMatch(/openSubtitlesSearch\(/);
    expect(SEARCH).toMatch(/napiProjektCheck\(/);
    expect(SEARCH).toMatch(/animeSubSearch\(/);
    // Rozwiązywane niezależnie (stopniowo dopisywane), więc nie blokujemy się na najwolniejszym.
    expect(SEARCH).toMatch(/Promise\.allSettled\(/);
    expect(SEARCH).toMatch(/appendResults\(/);
    expect(SEARCH).toMatch(/source === 'napi'/);
    expect(SEARCH).toMatch(/source === 'an'/);
  });

  it('routes each result to its own download endpoint', () => {
    expect(SEARCH).toMatch(/napiProjektDownload\(/);
    expect(SEARCH).toMatch(/animeSubDownload\(/);
    expect(SEARCH).toMatch(/openSubtitlesDownload\(/);
  });

  it('applies subtitle delay through the shared delay module', () => {
    expect(PANEL).toMatch(/adjustSubtitleDelay\(/);
    expect(PANEL).toMatch(/resetSubtitleDelay\(/);
  });
});
