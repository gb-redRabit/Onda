import type {
  AudioPipDock,
  AudioPipElementId,
  AudioPipLayoutKind,
  AudioPipState
} from '../../shared/types/pip';
import { safeAssign } from '../ipc/settings/settings-sanitizers';
import type { AudioPipEdge } from './audio-pip-display';

export function createEmptyAudioPipState(): AudioPipState {
  return {
    trackName: '',
    artist: '',
    coverData: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 1
  };
}

/** Applies an untrusted partial state from renderer IPC without prototype pollution. */
export function mergeAudioPipState(target: AudioPipState, update: Partial<AudioPipState>): void {
  // `safeAssign` odrzuca `__proto__`/`constructor`; stan przychodzi z IPC.
  for (const [key, value] of Object.entries(update)) {
    safeAssign(target as unknown as Record<string, unknown>, key, value);
  }
}

export type AudioPipUpdatePayload = {
  dock: AudioPipDock;
  layoutKind: AudioPipLayoutKind;
  elements: AudioPipElementId[];
  edge: AudioPipEdge;
  peeked: boolean;
  isPreview: boolean;
  state?: AudioPipState;
  cssVars: Record<string, string>;
};

export interface AudioPipUpdateSnapshot {
  dock: AudioPipDock;
  layoutKind: AudioPipLayoutKind;
  elements: AudioPipElementId[];
  edge: AudioPipEdge;
  peeked: boolean;
  isPreview: boolean;
  cssVars: Record<string, string>;
  state: AudioPipState;
}

export function buildAudioPipUpdatePayload(
  snapshot: AudioPipUpdateSnapshot,
  includeState = true
): AudioPipUpdatePayload {
  const payload: AudioPipUpdatePayload = {
    dock: snapshot.dock,
    layoutKind: snapshot.layoutKind,
    elements: snapshot.elements,
    edge: snapshot.edge,
    peeked: snapshot.peeked,
    isPreview: snapshot.isPreview,
    cssVars: snapshot.cssVars
  };
  if (includeState) payload.state = snapshot.state;
  return payload;
}
