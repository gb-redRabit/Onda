import { logger } from '@shared/logger';
import { AudioSecondary } from './audioSecondary';
import type { AudioGraph } from './audioGraph';

/**
 * Mostek między silnikiem a drugim strumieniem audio (ścieżka wideo).
 * Trzyma instancję `AudioSecondary` powiązaną z kontekstem grafu i odtwarza
 * kolejność rozłączania/ponownego podłączania źródła przy zmianie ścieżki.
 */
export class AudioEngineSecondaryController {
  private secondary: AudioSecondary | null = null;

  constructor(private readonly getGraph: () => AudioGraph) {}

  get hasSecondaryAudio(): boolean {
    return this.secondary?.hasSecondaryAudio ?? false;
  }

  set timeOffset(offset: number) {
    if (this.secondary) this.secondary.timeOffset = offset;
  }

  async connect(audioPath: string, timeOffset = 0): Promise<void> {
    await this.disconnect();
    const graph = this.getGraph();
    graph.ensureContext();

    if (graph.sourceNode) {
      try {
        graph.sourceNode.disconnect();
      } catch (e) {
        logger.warn('audioEngine', 'disconnect source node failed', e);
      }
    }

    if (!this.secondary) {
      this.secondary = new AudioSecondary(graph.audioCtx!, graph.gainNode!);
    }
    await this.secondary.connect(audioPath, timeOffset);
    try {
      if (graph.sourceNode && graph.gainNode) {
        graph.sourceNode.connect(graph.gainNode);
      }
    } catch (e) {
      logger.warn('audioEngine', 'reconnect source node failed', e);
    }
  }

  disconnect(): void {
    this.secondary?.disconnect();
  }

  /** Rozłącza i porzuca instancję związaną z kontekstem grafu (np. przy `destroy`). */
  reset(): void {
    this.disconnect();
    this.secondary = null;
  }

  seek(videoTime: number): void {
    this.secondary?.seek(videoTime);
  }

  play(): void {
    this.secondary?.play();
  }

  pause(): void {
    this.secondary?.pause();
  }
}
