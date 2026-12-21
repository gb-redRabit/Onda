import { ref, onUnmounted } from 'vue';
import type { MkvFont } from '@renderer/types/subtitles';
import { logger } from '@shared/logger';
import { createJassub, loadJassubWasmDataUrls } from '@renderer/utils/jassub';
import { subtitleTimeOffsetSeconds } from '@renderer/composables/subtitleDelay';

export interface PipSubtitleData {
  subContent: string;
  fonts: MkvFont[];
  availableFonts: Record<string, string>;
  subtitleDelayMs?: number;
}

export function usePipVideoSubtitle(videoRef: { value: HTMLVideoElement | null }) {
  const subsVisible = ref(true);
  let jassub: InstanceType<typeof import('jassub').default> | null = null;
  let lastSubtitleData: PipSubtitleData | null = null;
  let subtitleLoadSeq = 0;

  function destroyJassub(): void {
    if (jassub) {
      try {
        jassub.destroy();
      } catch {
        /* już zepsute */
      }
      jassub = null;
    }
  }

  async function loadSubtitle(data: PipSubtitleData) {
    const seq = ++subtitleLoadSeq;
    destroyJassub();
    try {
      const v = videoRef.value;
      if (!v) return;
      const fonts = data.fonts.map((f) => new Uint8Array(f.data));
      // JASSUB (z WASM) ładujemy dopiero, gdy w oknie PiP pojawią się napisy —
      // statyczny import dociągał ~2 MB WASM nawet do filmów bez napisów.
      const [jassubModule, { wasmDataUrl, modernWasmDataUrl }] = await Promise.all([
        import('jassub'),
        loadJassubWasmDataUrls()
      ]);
      if (seq !== subtitleLoadSeq) return;
      const JASSUB = jassubModule.default;
      const availableFonts: Record<string, string> = {};
      for (const [k, val] of Object.entries(data.availableFonts)) {
        try {
          availableFonts[k] = new URL(val, document.baseURI).href;
        } catch {
          availableFonts[k] = val;
        }
      }
      if (seq !== subtitleLoadSeq) return;
      const instance = await createJassub(JASSUB, {
        video: v,
        subContent: data.subContent,
        fonts,
        availableFonts,
        timeOffset: subtitleTimeOffsetSeconds(data.subtitleDelayMs ?? 0),
        queryFonts: 'local',
        wasmUrlOverride: wasmDataUrl,
        modernWasmUrlOverride: modernWasmDataUrl
      });
      if (seq !== subtitleLoadSeq) {
        try {
          instance.destroy();
        } catch {
          /* zastąpione */
        }
        return;
      }
      jassub = instance;
    } catch (err) {
      if (seq !== subtitleLoadSeq) return;
      logger.error('pip-video', 'JASSUB init failed – subtitles disabled', err);
      destroyJassub();
    }
  }

  function clearSubtitle() {
    subtitleLoadSeq++;
    destroyJassub();
  }

  function toggleSubtitles() {
    subsVisible.value = !subsVisible.value;
    if (subsVisible.value && lastSubtitleData) {
      loadSubtitle(lastSubtitleData);
    } else {
      clearSubtitle();
    }
  }

  function receiveSubtitle(data: PipSubtitleData | null) {
    // Ten sam plik napisów, zmienione tylko opóźnienie → sam offset, bez przeładowania.
    const delayOnly =
      !!data && !!jassub && lastSubtitleData?.subContent === data.subContent && subsVisible.value;
    lastSubtitleData = data;
    if (delayOnly) {
      jassub!.timeOffset = subtitleTimeOffsetSeconds(data!.subtitleDelayMs ?? 0);
      return;
    }
    if (data && data.subContent && subsVisible.value) loadSubtitle(data);
    else clearSubtitle();
  }

  onUnmounted(() => {
    clearSubtitle();
  });

  return {
    subsVisible,
    toggleSubtitles,
    receiveSubtitle,
    clearSubtitle
  };
}
