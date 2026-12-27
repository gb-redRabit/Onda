import { logger } from '@shared/logger';
import type { EqBand } from '@renderer/utils/constants/audio';
import { iirCoefficients } from '@renderer/utils/eqBiquad';

// Stała liczba slotów filtrów (neutralne, gdy nieużywane) — dzięki temu dodawanie/usuwanie
// pasm nie wymaga przebudowy łańcucha.
const EQ_SLOTS = 12;
const PASSTHROUGH = { feedforward: [1, 0, 0], feedback: [1, 0, 0] };

export interface AudioGraphNodeState {
  analyserNode: AnalyserNode | null;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  eqFilters: AudioNode[];
  preampNode: GainNode | null;
  monitorNode: GainNode | null;
  nightCompressor: DynamicsCompressorNode | null;
  nightMakeup: GainNode | null;
  nightDialogueEq: BiquadFilterNode | null;
  delayNode: DelayNode | null;
  videoSourceNode: MediaElementAudioSourceNode | null;
  videoGainNode: GainNode | null;
  videoSourceEl: HTMLVideoElement | null;
}

export interface CoreGraphNodes {
  analyserNode: AnalyserNode;
  gainNode: GainNode;
  preampNode: GainNode;
  monitorNode: GainNode;
  nightCompressor: DynamicsCompressorNode;
  nightMakeup: GainNode;
  nightDialogueEq: BiquadFilterNode;
  delayNode: DelayNode;
}

export function createCoreGraphNodes(ctx: AudioContext): CoreGraphNodes {
  const analyserNode = ctx.createAnalyser();
  analyserNode.fftSize = 2048;
  const gainNode = ctx.createGain();
  const preampNode = ctx.createGain();
  const monitorNode = ctx.createGain();
  const nightCompressor = ctx.createDynamicsCompressor();
  const nightMakeup = ctx.createGain();
  const nightDialogueEq = ctx.createBiquadFilter();
  nightDialogueEq.type = 'peaking';
  nightDialogueEq.frequency.value = 2500;
  nightDialogueEq.Q.value = 1;
  const delayNode = ctx.createDelay(1);
  return {
    analyserNode,
    gainNode,
    preampNode,
    monitorNode,
    nightCompressor,
    nightMakeup,
    nightDialogueEq,
    delayNode
  };
}

export function createEqFilters(
  ctx: AudioContext,
  bands: readonly EqBand[],
  enabled: boolean
): AudioNode[] {
  const slots = Math.max(EQ_SLOTS, bands.length);
  return Array.from({ length: slots }, (_, i) => {
    const band = enabled && bands[i]?.enabled !== false ? bands[i] : undefined;
    const c = band ? iirCoefficients(band, ctx.sampleRate) : PASSTHROUGH;
    return ctx.createIIRFilter(c.feedforward, c.feedback);
  });
}

/** Łączy filtry IIR szeregowo i podłącza ostatni do preampu (jeśli istnieje). */
export function connectEqFilterChain(
  filters: readonly AudioNode[],
  preampNode: GainNode | null
): void {
  const first = filters[0];
  if (!first) return;
  let prev: AudioNode = first;
  for (let i = 1; i < filters.length; i++) {
    prev.connect(filters[i]);
    prev = filters[i];
  }
  if (preampNode) prev.connect(preampNode);
}

/** Podłącza [źródło/wideo] do AKTUALNEJ głowy łańcucha (bez przebudowy filtrów). */
export function connectGraphChainHead(
  state: Pick<AudioGraphNodeState, 'eqFilters' | 'sourceNode' | 'videoGainNode'>
): void {
  const first = state.eqFilters[0];
  if (!first) return;
  if (state.sourceNode) state.sourceNode.connect(first);
  if (state.videoGainNode) state.videoGainNode.connect(first);
}

/** Sygnatura bieżących pasm/trybu/próbkowania — pozwala pominąć zbędną przebudowę. */
export function computeGraphEqSignature(
  bands: readonly EqBand[],
  enabled: boolean,
  sampleRate: number
): string {
  const signatureBands = bands
    .map(
      (b) =>
        `${b.type}:${b.frequency}:${b.q}:${b.gain}:${b.slope ?? ''}:${b.enabled === false ? 0 : 1}`
    )
    .join('|');
  return `${enabled ? 1 : 0}@${sampleRate}@${signatureBands}`;
}

export function disconnectQuietly(node: AudioNode | null | undefined): void {
  try {
    node?.disconnect();
  } catch {
    /* ok */
  }
}

function disconnectWithWarn(node: AudioNode | null | undefined, message: string): void {
  try {
    node?.disconnect();
  } catch (e) {
    logger.warn('audioEngine', message, e);
  }
}

export function disconnectGraphSources(
  state: Pick<AudioGraphNodeState, 'sourceNode' | 'videoSourceNode'>
): void {
  disconnectWithWarn(state.sourceNode, 'disconnect source node failed');
  disconnectWithWarn(state.videoSourceNode, 'disconnect video source node failed');
}

export function disconnectAllGraphNodes(state: AudioGraphNodeState): void {
  disconnectGraphSources(state);
  disconnectWithWarn(state.videoGainNode, 'disconnect video gain node failed');
  state.videoSourceNode = null;
  state.videoGainNode = null;
  state.videoSourceEl = null;
  disconnectWithWarn(state.gainNode, 'disconnect gain node failed');
  disconnectWithWarn(state.analyserNode, 'disconnect analyser failed');
  for (const filter of state.eqFilters) {
    disconnectWithWarn(filter, 'disconnect eq filter failed');
  }
  for (const node of [
    state.preampNode,
    state.monitorNode,
    state.nightCompressor,
    state.nightMakeup,
    state.nightDialogueEq,
    state.delayNode
  ]) {
    disconnectWithWarn(node, 'disconnect graph node failed');
  }
}

export function disconnectVideoNodes(
  state: Pick<AudioGraphNodeState, 'videoSourceNode' | 'videoGainNode' | 'videoSourceEl'>
): void {
  disconnectWithWarn(
    state.videoSourceNode,
    'disconnectVideoElement: video source disconnect failed'
  );
  disconnectWithWarn(state.videoGainNode, 'disconnectVideoElement: video gain disconnect failed');
  state.videoSourceNode = null;
  state.videoGainNode = null;
  state.videoSourceEl = null;
}

/** Wyłączony tryb = parametry neutralne (łańcuch zostaje, ale nic nie zmienia). */
export function applyGraphNightParams(
  state: Pick<AudioGraphNodeState, 'nightCompressor' | 'nightMakeup' | 'nightDialogueEq'>,
  enabled: boolean
): void {
  if (state.nightCompressor) {
    state.nightCompressor.threshold.value = enabled ? -32 : 0;
    state.nightCompressor.knee.value = enabled ? 24 : 0;
    state.nightCompressor.ratio.value = enabled ? 12 : 1;
    state.nightCompressor.attack.value = enabled ? 0.003 : 0;
    state.nightCompressor.release.value = 0.25;
  }
  // +6 dB wyrównania po kompresji, żeby dialogi nie zniknęły pod progiem.
  if (state.nightMakeup) state.nightMakeup.gain.value = enabled ? Math.pow(10, 6 / 20) : 1;
  if (state.nightDialogueEq) state.nightDialogueEq.gain.value = enabled ? 4 : 0;
}
