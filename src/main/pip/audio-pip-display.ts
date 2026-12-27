import { BrowserWindow, screen } from 'electron';
import {
  type AudioPipDock,
  type AudioPipElementId,
  getAudioPipSize,
  isAudioPipEdgeDock
} from '../../shared/types/pip';
import { computePipPosition } from './pip-position';
import { computeEdgePeekBounds } from './pip-edge-position';

export type AudioPipEdge = 'top' | 'bottom' | 'left' | 'right' | null;
export type AudioPipBounds = { x: number; y: number; width: number; height: number };

export function getAudioPipDisplay(mainWindow: BrowserWindow | null): Electron.Display {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const bounds = mainWindow.getBounds();
    if (bounds.width > 0 && bounds.height > 0) {
      try {
        return screen.getDisplayMatching(bounds);
      } catch {
        // Fall back to the primary display.
      }
    }
  }
  return screen.getPrimaryDisplay();
}

/**
 * Updates the cached display bounds and returns whether the display moved/resized
 * enough to require repositioning the PiP window.
 */
export function updateAudioPipDisplayBounds(
  cache: Map<number, AudioPipBounds>,
  display?: Electron.Display
): boolean {
  if (!display?.bounds) return true;
  const b = display.bounds;
  const prev = cache.get(display.id);
  if (
    prev &&
    Math.abs(prev.x - b.x) < 1 &&
    Math.abs(prev.y - b.y) < 1 &&
    Math.abs(prev.width - b.width) < 1 &&
    Math.abs(prev.height - b.height) < 1
  ) {
    return false;
  }
  cache.set(display.id, { x: b.x, y: b.y, width: b.width, height: b.height });
  return true;
}

export function getAudioPipDockSize(
  display: Electron.Display,
  dock: AudioPipDock,
  elements: readonly AudioPipElementId[]
): { width: number; height: number } {
  const wa = display.workArea;
  return getAudioPipSize(dock, elements, {
    width: wa.width,
    height: wa.height
  });
}

export function audioPipEdgeForDock(dock: AudioPipDock): AudioPipEdge {
  if (!isAudioPipEdgeDock(dock)) return null;
  return dock as 'top' | 'bottom' | 'left' | 'right';
}

export function computeAudioPipWindowBounds(args: {
  dock: AudioPipDock;
  edge: AudioPipEdge;
  peeked: boolean;
  sliver: number;
  workArea: Electron.Rectangle;
  size: { width: number; height: number };
}): AudioPipBounds {
  if (args.edge) {
    return computeEdgePeekBounds({
      dock: args.edge,
      peeked: args.peeked,
      sliver: args.sliver,
      workArea: args.workArea,
      size: args.size
    });
  }
  return computePipPosition({
    position: args.dock,
    ...args.size,
    workArea: args.workArea
  });
}
