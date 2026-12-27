import { computed, ref } from 'vue';
import type { usePlayerStore } from '@renderer/stores/player';
import type { useUIStore } from '@renderer/stores/ui';

interface SubtitleSearchOptions {
  player: ReturnType<typeof usePlayerStore>;
  ui: ReturnType<typeof useUIStore>;
  t: (key: string) => string;
}

/** Ujednolicony wiersz wyników: OpenSubtitles (tytuł), NapiProjekt (hash), AnimeSub (tytuł). */
interface PanelResult {
  source: 'os' | 'napi' | 'an';
  fileId?: number;
  animeId?: string;
  animeSh?: string;
  language: string;
  release: string;
  downloads: number;
}

/**
 * Wyszukiwanie napisów online (OpenSubtitles + NapiProjekt + AnimeSub) i pobieranie
 * wybranego wyniku. Źródła odpytywane są równolegle; wyniki starego zapytania nie
 * dopisują się do nowego dzięki licznikowi `searchSeq`.
 */
export function useSubtitleSearch(options: SubtitleSearchOptions) {
  const { player, ui, t } = options;
  const searchQuery = ref('');
  const searchLang = ref('pl');
  const searching = ref(false);
  const downloading = ref<string | null>(null);
  const results = ref<PanelResult[]>([]);
  const searchError = ref('');
  const searched = ref(false);

  const searchErrorText = computed(() => {
    switch (searchError.value) {
      case '':
        return '';
      case 'missing-api-key':
        return t('subtitles.onlineNoKey');
      case 'rate-limit':
        return t('subtitles.onlineRateLimit');
      case 'missing-query':
        return t('subtitles.onlineQueryRequired');
      default:
        return searchError.value;
    }
  });

  function defaultQuery(): string {
    const name = player.currentTrack?.name ?? '';
    return name
      .replace(/\.[^.]+$/, '')
      .replace(/[._]+/g, ' ')
      .trim();
  }

  function resultKey(result: PanelResult): string {
    if (result.source === 'napi') return 'napi';
    if (result.source === 'an') return `an-${result.animeId}`;
    return `os-${result.fileId}`;
  }

  /** Krótka plakietka dostawcy: OS / NP / AN. */
  function sourceBadge(source: PanelResult['source']): string {
    if (source === 'napi') return 'NP';
    if (source === 'an') return 'AN';
    return 'OS';
  }

  function sourceTitle(source: PanelResult['source']): string {
    if (source === 'napi') return 'NapiProjekt';
    if (source === 'an') return 'AnimeSub.info';
    return 'OpenSubtitles';
  }

  function appendResults(items: PanelResult[]): void {
    results.value = [...results.value, ...items];
  }

  let searchSeq = 0;

  async function runSearch(): Promise<void> {
    if (!searchQuery.value.trim()) searchQuery.value = defaultQuery();
    const query = searchQuery.value.trim();
    if (!query) return;
    const videoPath = player.currentTrack?.path;
    const seq = ++searchSeq;
    searching.value = true;
    searchError.value = '';
    results.value = [];
    searched.value = false;

    let osError = '';
    const pending: Array<Promise<void>> = [];

    pending.push(
      (videoPath
        ? window.api.napiProjektCheck({ videoPath }).catch(() => null)
        : Promise.resolve(null)
      ).then((napi) => {
        if (seq !== searchSeq || !napi?.found) return;
        appendResults([
          { source: 'napi', language: 'pl', release: t('subtitles.napiDownload'), downloads: 0 }
        ]);
      })
    );

    pending.push(
      window.api
        .animeSubSearch({ query })
        .catch(() => null)
        .then((anime) => {
          if (seq !== searchSeq || !anime?.success) return;
          appendResults(
            anime.results.map((r) => ({
              source: 'an' as const,
              animeId: r.id,
              animeSh: r.sh,
              language: r.language || 'pl',
              release: r.title,
              downloads: 0
            }))
          );
        })
    );

    pending.push(
      window.api
        .openSubtitlesSearch({ query, languages: searchLang.value || undefined })
        .catch(() => null)
        .then((os) => {
          if (seq !== searchSeq || !os) return;
          if (!os.success) {
            osError = os.error || 'unknown';
            return;
          }
          appendResults(
            os.results.map((r) => ({
              source: 'os' as const,
              fileId: r.fileId,
              language: r.language || '',
              release: r.release,
              downloads: r.downloads
            }))
          );
        })
    );

    await Promise.allSettled(pending);
    if (seq !== searchSeq) return;
    if (!results.value.length && osError) searchError.value = osError;
    searching.value = false;
    searched.value = true;
  }

  async function downloadResult(result: PanelResult): Promise<void> {
    downloading.value = resultKey(result);
    const videoPath = player.currentTrack?.path ?? '';
    try {
      const res =
        result.source === 'napi'
          ? await window.api.napiProjektDownload({ videoPath })
          : result.source === 'an'
            ? await window.api.animeSubDownload({
                id: result.animeId ?? '',
                sh: result.animeSh ?? '',
                videoPath
              })
            : await window.api.openSubtitlesDownload({
                fileId: result.fileId ?? 0,
                videoPath: player.currentTrack?.path,
                language: result.language || searchLang.value
              });
      if (res.success && res.path) {
        const added = await player.loadCustomSubtitles([res.path]);
        if (added > 0) {
          ui.notify('success', t('subtitles.onlineDownloaded'));
          return;
        }
      }
      if (res.error === 'not-found') ui.notify('info', t('subtitles.napiNotFound'));
      else if (res.error === 'no-session') ui.notify('error', t('subtitles.animeNoSession'));
      else if (result.source === 'an') {
        ui.notify('error', t('subtitles.animeDownloadError'), res.error);
      } else ui.notify('error', t('subtitles.onlineError'), res.error);
    } catch (e) {
      ui.notify('error', t('subtitles.onlineError'), String(e));
    } finally {
      downloading.value = null;
    }
  }

  return {
    searchQuery,
    searchLang,
    searching,
    downloading,
    results,
    searchError,
    searched,
    searchErrorText,
    resultKey,
    sourceBadge,
    sourceTitle,
    runSearch,
    downloadResult
  };
}
