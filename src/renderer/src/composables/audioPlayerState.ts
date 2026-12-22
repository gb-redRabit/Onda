import { effectScope, ref, watch } from 'vue';
import { audioEngine } from '@renderer/modules/audioEngine';
import { usePlayerStore } from '@renderer/stores/player';
import { isCoreShell } from '@renderer/utils/runtimeMode';
import { sendCoreCommand } from '@renderer/core/coreClient';

export const currentTime = ref(0);
export const duration = ref(0);
export const buffered = ref(0);
// Rzeczywisty stan elementu audio (aktualizowany dla WSZYSTKICH typów, w tym `stream`).
// Używane m.in. przez PiP audio, żeby nie pokazywać go dla wyciszonego/zakończonego strumienia,
// gdy `player.isPlaying` jest nieaktualne (dla `stream` nie jest synchronizowane).
export const isPlaying = ref(false);
export const volume = ref(0.8);
export const mediaEl = ref<HTMLAudioElement | null>(null);
export const isReady = ref(false);
export const error = ref<string | null>(null);
// Prawda między momentem zlecenia ładowania a momentem, gdy element staje się odtwarzalny
// (używane dla wskaźnika "buforowania"; strumienie również się na tym opierają).
export const isLoading = ref(false);

let abLoopWatchStarted = false;
// Watchery modułowe muszą żyć poza zakresem komponentu, który pierwszy wywoła
// `useAudioPlayer()`; inaczej odmontowanie paska/route'u zabija pętlę A–B.
const detachedWatchScope = effectScope(true);

/**
 * Pętla A–B dla audio. Wcześniej żyła w `PlayerBar`, który jest odmontowywany
 * na trasach `/audio` i `/player` — tam pętla po cichu przestawała działać.
 * Jeden watcher na moduł obsługuje oba tryby (lokalny silnik i Core).
 */
export function ensureAbLoopWatcher(): void {
  if (abLoopWatchStarted) return;
  abLoopWatchStarted = true;
  detachedWatchScope.run(() => {
    watch(currentTime, (time) => {
      const target = usePlayerStore().abLoopTarget(time);
      if (target === null) return;
      if (isCoreShell()) {
        currentTime.value = target;
        sendCoreCommand({ type: 'seek', time: target });
        return;
      }
      audioEngine.seek(target);
    });
  });
}
