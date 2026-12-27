import { BrowserWindow, screen } from 'electron';
import type { AudioPipState } from '../../shared/types/pip';
import {
  type AudioPipDock,
  type AudioPipElementId,
  type AudioPipLayoutKind,
  type AudioPipLayoutOpts,
  audioPipLayoutKind,
  isAudioPipEdgeDock
} from '../../shared/types/pip';
import { PeekController } from './peek-controller';
import { createWindow } from '../windows/window-factory';
import { logger } from '../../shared/logger';
import { sendToWindow } from '../utils/broadcast';
import { DEFAULT_CORNER_ELEMENTS, DEFAULT_EDGE_ELEMENTS, PREVIEW_STATE } from './pip-defaults';
import { registerAudioPipIpc, removeAudioPipIpc } from './audio-pip-ipc';
import {
  audioPipEdgeForDock,
  computeAudioPipWindowBounds,
  getAudioPipDisplay,
  getAudioPipDockSize,
  updateAudioPipDisplayBounds,
  type AudioPipBounds
} from './audio-pip-display';
import { buildAudioPipWindowOptions } from './audio-pip-window';
import {
  buildAudioPipUpdatePayload,
  createEmptyAudioPipState,
  mergeAudioPipState,
  type AudioPipUpdatePayload
} from './audio-pip-update';

export class AudioPipManager {
  private window: BrowserWindow | null = null;
  private ready = false;
  private mainWindow: BrowserWindow | null = null;
  private focusHandler: (() => void) | null = null;
  private dock: AudioPipDock = 'bottom-right';
  private cornerElements: AudioPipElementId[] = [...DEFAULT_CORNER_ELEMENTS];
  private edgeElements: AudioPipElementId[] = [...DEFAULT_EDGE_ELEMENTS];
  private autoHide = true;
  private isPreview = false;
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private cssVars: Record<string, string> = {};
  private displayBoundsCache = new Map<number, AudioPipBounds>();
  private readonly sliver = 5;
  private readonly peek = new PeekController({
    canPeek: () => this.shouldAutoHide(),
    isWindowVisible: () => {
      const win = this.window;
      return !!win && !win.isDestroyed() && win.isVisible();
    },
    applyPeeked: () => this.applyPeekBounds(),
    onChanged: () => this.updateUi(false)
  });
  private currentState: AudioPipState = createEmptyAudioPipState();

  private onDisplayMetricsChanged = (_event: unknown, display?: Electron.Display): void => {
    if (!updateAudioPipDisplayBounds(this.displayBoundsCache, display)) return;
    this.repositionForDisplayChange();
  };

  private repositionForDisplayChange = (): void => {
    if (this.window && !this.window.isDestroyed() && this.window.isVisible()) {
      this.peek.cancelDelay();
      this.positionWindow();
    }
  };

  setMainWindow(win: BrowserWindow): void {
    if (this.mainWindow === win) return;
    if (this.mainWindow && this.focusHandler) {
      this.mainWindow.removeListener('focus', this.focusHandler);
    }
    this.mainWindow = win;
    this.focusHandler = () => {
      if (this.isPreview) return;
      this.autoHideNow();
    };
    win.on('focus', this.focusHandler);
  }

  init(): void {
    this.registerIpc();
    screen.on('display-metrics-changed', this.onDisplayMetricsChanged);
    screen.on('display-added', this.repositionForDisplayChange);
    screen.on('display-removed', this.repositionForDisplayChange);
    // Bez prewarmu przy starcie: okno powstaje w `show()`/`prewarm()` (IPC).
    // Ukryty PiP nie może blokować zamknięcia aplikacji.
  }

  /** Jawny prewarm z IPC (np. po starcie apki). */
  prewarm(): void {
    try {
      this.ensureWindow();
    } catch {
      /* noop */
    }
  }

  setLayout(opts: AudioPipLayoutOpts): void {
    let changed = false;
    if (opts.dock && opts.dock !== this.dock) {
      this.dock = opts.dock;
      this.peek.reset();
      changed = true;
    }
    if (opts.cornerElements) {
      this.cornerElements = [...opts.cornerElements];
      changed = true;
    }
    if (opts.edgeElements) {
      this.edgeElements = [...opts.edgeElements];
      changed = true;
    }
    if (typeof opts.autoHide === 'boolean' && opts.autoHide !== this.autoHide) {
      this.autoHide = opts.autoHide;
      this.peek.reset();
      changed = true;
    }
    if (changed && this.window && !this.window.isDestroyed() && this.window.isVisible()) {
      this.positionWindow();
      this.updateUi(false);
    }
  }

  setDock(dock: AudioPipDock): void {
    this.setLayout({ dock });
  }

  setTheme(vars: Record<string, string>): void {
    this.cssVars = vars;
    if (this.window && !this.window.isDestroyed() && this.ready) {
      this.window.webContents.send('audio-pip:theme', vars);
    }
  }

  show(state: AudioPipState, opts?: AudioPipLayoutOpts): void {
    if (opts) this.setLayout(opts);
    mergeAudioPipState(this.currentState, state);
    this.isPreview = false;
    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    this.peek.reset();
    this.peek.setMouseInside(false);
    this.ensureWindow();
    if (!(this.window?.isVisible() ?? false)) {
      this.positionWindow();
    }
    this.window?.showInactive();
    this.window?.setAlwaysOnTop(true, 'screen-saver');
    this.peek.schedule();
    this.updateUi();
  }

  hide(): void {
    this.peek.setMouseInside(false);
    this.isPreview = false;
    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    if (this.window && !this.window.isDestroyed()) {
      this.window.hide();
    }
  }

  /**
   * Niszczy ukryte okno, żeby oddać ~100 MB renderera. IPC i listenery ekranu
   * zostają; następne `show()`/`prewarm()` odtworzy okno przez `ensureWindow()`.
   * Nie ruszamy aktywnego PiP — wywołujący sprawdza `isActive` po stronie renderera.
   */
  releaseWindow(): void {
    if (this.isPreview) return;
    if (this.window && !this.window.isDestroyed()) {
      this.window.destroy();
    }
    this.window = null;
    this.ready = false;
    this.peek.reset();
  }

  autoHideNow(): void {
    if (this.isPreview) return;
    this.hide();
  }

  private shouldAutoHide(): boolean {
    return this.autoHide && isAudioPipEdgeDock(this.dock) && !this.isPreview;
  }

  private activeElements(): AudioPipElementId[] {
    return isAudioPipEdgeDock(this.dock) ? this.edgeElements : this.cornerElements;
  }

  private layoutKind(): AudioPipLayoutKind {
    return audioPipLayoutKind(this.dock);
  }

  private applyPeekBounds(): void {
    const win = this.window;
    if (!win || win.isDestroyed()) return;
    const edge = audioPipEdgeForDock(this.dock);
    if (!edge) return;
    try {
      const display = getAudioPipDisplay(this.mainWindow);
      const size = getAudioPipDockSize(display, this.dock, this.activeElements());
      win.setBounds(
        computeAudioPipWindowBounds({
          dock: this.dock,
          edge,
          peeked: this.peek.peeked,
          sliver: this.sliver,
          workArea: display.workArea,
          size
        })
      );
    } catch (e) {
      logger.warn('audio-pip', 'reposition failed', e);
    }
  }

  update(state: Partial<AudioPipState>): void {
    mergeAudioPipState(this.currentState, state);
    if (this.window && !this.window.isDestroyed() && this.window.isVisible()) {
      this.updateUi();
    }
  }

  stop(): void {
    this.hide();
    this.peek.reset();
    this.currentState = createEmptyAudioPipState();
  }

  showPreview(opts: AudioPipLayoutOpts): boolean {
    if (opts) this.setLayout(opts);
    this.isPreview = true;
    this.peek.reset();
    this.peek.setMouseInside(false);
    Object.assign(this.currentState, PREVIEW_STATE);
    this.ensureWindow();
    this.positionWindow();
    this.window?.showInactive();
    this.window?.setAlwaysOnTop(true, 'screen-saver');
    this.updateUi();
    return true;
  }

  hidePreview(): void {
    if (!this.isPreview) return;
    this.isPreview = false;
    if (this.window && !this.window.isDestroyed()) {
      this.window.hide();
    }
  }

  updatePreview(opts: AudioPipLayoutOpts): void {
    if (!this.isPreview) return;
    this.setLayout(opts);
    Object.assign(this.currentState, PREVIEW_STATE);
    if (this.window && !this.window.isDestroyed() && this.window.isVisible()) {
      this.positionWindow();
      this.updateUi();
    }
  }

  isPreviewShowing(): boolean {
    return this.isPreview && !!this.window && !this.window.isDestroyed() && this.window.isVisible();
  }

  private ensureWindow(): BrowserWindow {
    if (!this.window || this.window.isDestroyed()) {
      this.ready = false;
      this.createWindow();
    }
    return this.window!;
  }

  private createWindow(): void {
    const display = getAudioPipDisplay(this.mainWindow);
    const winSize = getAudioPipDockSize(display, this.dock, this.activeElements());

    this.window = createWindow(
      buildAudioPipWindowOptions(winSize, () => {
        this.window = null;
        this.ready = false;
        this.peek.reset();
        this.isPreview = false;
        // Okno główne może być już zniszczone (quit / factory reset) — surowe
        // `webContents.send` tutaj zawiesiłoby główny proces.
        sendToWindow(this.mainWindow, 'audio-pip:closed');
      })
    );

    this.window.setAlwaysOnTop(true, 'screen-saver');

    this.window.webContents.on('did-finish-load', () => {
      this.ready = true;
      // Natychmiast dopychamy theme żeby pierwsze klatki miały kolory apki.
      this.updateUi();
    });
  }

  private positionWindow(): void {
    if (!this.window || this.window.isDestroyed()) return;
    const display = getAudioPipDisplay(this.mainWindow);
    const winSize = getAudioPipDockSize(display, this.dock, this.activeElements());
    this.window.setBounds(
      computeAudioPipWindowBounds({
        dock: this.dock,
        edge: audioPipEdgeForDock(this.dock),
        peeked: this.peek.peeked,
        sliver: this.sliver,
        workArea: display.workArea,
        size: winSize
      })
    );
  }

  private updatePayload(includeState = true): AudioPipUpdatePayload {
    return buildAudioPipUpdatePayload(
      {
        dock: this.dock,
        layoutKind: this.layoutKind(),
        elements: this.activeElements(),
        edge: audioPipEdgeForDock(this.dock),
        peeked: this.peek.peeked,
        isPreview: this.isPreview,
        cssVars: this.cssVars,
        state: this.currentState
      },
      includeState
    );
  }

  private updateUi(includeState = true): void {
    if (!this.window || this.window.isDestroyed() || !this.ready) {
      return;
    }
    this.window.webContents.send('audio-pip:update', this.updatePayload(includeState));
  }

  private registerIpc(): void {
    registerAudioPipIpc({
      mainWindow: () => this.mainWindow,
      isPreview: () => this.isPreview,
      onTimeUpdate: (state) => {
        mergeAudioPipState(this.currentState, state);
        if (this.window && !this.window.isDestroyed() && this.window.isVisible() && this.ready) {
          this.window.webContents.send('audio-pip:update', this.updatePayload());
        }
      },
      onVizData: (data) => {
        if (!this.activeElements().includes('viz')) return;
        if (this.window && !this.window.isDestroyed() && this.window.isVisible() && this.ready) {
          this.window.webContents.send('audio-pip:vizData', data);
        }
      },
      setTheme: (vars) => this.setTheme(vars),
      setMouseInside: (inside) => this.peek.setMouseInside(inside),
      unpeek: () => this.peek.unpeek(),
      schedulePeek: () => this.peek.schedule()
    });
  }

  isShowing(): boolean {
    return !!this.window && !this.window.isDestroyed() && this.window.isVisible();
  }

  destroy(): void {
    this.peek.cancelDelay();
    if (this.mainWindow && this.focusHandler) {
      this.mainWindow.removeListener('focus', this.focusHandler);
    }
    this.focusHandler = null;
    this.mainWindow = null;
    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    if (this.window && !this.window.isDestroyed()) {
      this.window.destroy();
    }
    this.window = null;
    this.ready = false;
    screen.removeListener('display-metrics-changed', this.onDisplayMetricsChanged);
    screen.removeListener('display-added', this.repositionForDisplayChange);
    screen.removeListener('display-removed', this.repositionForDisplayChange);
    removeAudioPipIpc();
  }
}

export const audioPipManager = new AudioPipManager();
