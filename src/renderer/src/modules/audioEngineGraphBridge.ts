import type { EqBand } from '@renderer/utils/constants/audio';
import { AudioGraph } from './audioGraph';

/**
 * Graph lifecycle, EQ, context and video delegation for the audio engine.
 * Kept as a base class so the public engine API keeps its prototype methods
 * while the graph wiring lives separately from transport/stream scheduling.
 */
export abstract class AudioEngineGraphBridge {
  protected readonly graph = new AudioGraph();

  protected abstract getEffectiveVolume(): number;

  get sourceNode(): MediaElementAudioSourceNode | null {
    return this.graph.sourceNode;
  }

  get videoSourceNode(): MediaElementAudioSourceNode | null {
    return this.graph.videoSourceNode;
  }

  get videoGainNode(): GainNode | null {
    return this.graph.videoGainNode;
  }

  get eqFilters(): AudioNode[] {
    return this.graph.eqFilters;
  }

  // Create the AudioContext ahead of time while idle so the first play click
  // does not synchronously pay the one-off context creation cost.
  warmUp(): void {
    this.graph.ensureContext();
  }

  setEqBands(bands: readonly EqBand[]): void {
    this.graph.setEqBands(bands);
  }

  setEqPreamp(db: number): void {
    this.graph.setEqPreamp(db);
  }

  setEqEnabled(enabled: boolean): void {
    this.graph.setEqEnabled(enabled);
  }

  setEqMono(on: boolean): void {
    this.graph.setEqMono(on);
  }

  setNightMode(on: boolean): void {
    this.graph.setNightMode(on);
  }

  setAudioDelayMs(ms: number): void {
    this.graph.setAudioDelayMs(ms);
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.graph.getAnalyserNode();
  }

  getAudioContext(): AudioContext | null {
    return this.graph.getAudioContext();
  }

  resumeContext(): void {
    this.graph.resumeContext();
  }

  resume(): void {
    if (!this.graph.audioCtx) {
      this.graph.ensureContext();
    }
    this.graph.resumeContext();
  }

  connectVideoElement(videoEl: HTMLVideoElement): void {
    this.graph.connectVideoElement(videoEl, this.getEffectiveVolume());
  }

  disconnectVideoElement(): void {
    this.graph.disconnectVideoElement();
  }

  setVideoVolume(v: number): void {
    this.graph.setVideoVolume(v);
  }
}
