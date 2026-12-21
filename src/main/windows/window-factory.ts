import { BrowserWindow, BrowserWindowConstructorOptions } from 'electron';
import { join } from 'path';
import { is } from '@electron-toolkit/utils';
import { installNavigationGuard } from './navigation-guard';
import { openExternalWithConsent } from './external-links';
import { windowIcon } from './window-icon';
import { logger } from '../../shared/logger';

// Jedyne miejsce, które buduje każde BrowserWindow w Onda (plan 2.8 / audit Top 2):
// wzmocnione webPreferences, strażnik nawigacji, zdarzenia stanu okna i polityka
// "otwieraj linki zewnętrzne w przeglądarce OS" były wcześniej kopiowane w każdym
// kreatorze okien. Wywołujący przekazują teraz tylko to, co naprawdę się różni.
export interface WindowFactoryOptions extends BrowserWindowConstructorOptions {
  /** Trasa SPA przekazywana jako hash URL (np. `/explorer/window/1`). */
  hash?: string;
  /** Dedykowany entry renderera zamiast SPA (np. `pip.html`). */
  htmlFile?: string;
  /** Absolutna ścieżka lokalnego HTML poza rendererem (np. `resources/splash.html`). */
  loadFilePath?: string;
  /** Pokaż + skup w `ready-to-show`. Ignorowane, gdy podano `onReadyToShow`. */
  autoShow?: boolean;
  /** Otwieraj http/https/mailto na zewnątrz i odrzucaj nawigację w oknie. */
  openExternal?: boolean;
  onReadyToShow?: (win: BrowserWindow) => void;
  onClosed?: (win: BrowserWindow) => void;
}

export function createWindow(options: WindowFactoryOptions): BrowserWindow {
  const {
    hash,
    htmlFile,
    loadFilePath,
    autoShow = true,
    openExternal = true,
    icon,
    onReadyToShow,
    onClosed,
    webPreferences,
    ...browserOptions
  } = options;

  const win = new BrowserWindow({
    icon: icon ?? windowIcon(),
    ...browserOptions,
    webPreferences: {
      // Caller-specific options first; security flags last so no caller (or a
      // future refactor) can weaken them by passing its own webPreferences.
      ...webPreferences,
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true
    }
  });

  if (onReadyToShow) {
    win.on('ready-to-show', () => onReadyToShow(win));
  } else if (autoShow) {
    win.on('ready-to-show', () => {
      win.show();
      win.focus();
    });
  }

  if (onClosed) {
    win.on('closed', () => onClosed(win));
  }

  win.on('maximize', () => {
    win.webContents.send('window:maximized', true);
  });
  win.on('unmaximize', () => {
    win.webContents.send('window:maximized', false);
  });
  win.on('enter-full-screen', () => {
    win.webContents.send('window:fullscreenChanged', true);
  });
  win.on('leave-full-screen', () => {
    win.webContents.send('window:fullscreenChanged', false);
  });

  // Zawsze rejestrujemy handler: bez niego Electron pozwala otwierać dowolne
  // nowe okna z renderera (np. ze splash). Otwieranie zewnętrzne tylko gdy
  // okno jawnie na to pozwala, i tylko dla http(s)/mailto.
  win.webContents.setWindowOpenHandler((details) => {
    if (openExternal) {
      try {
        const parsed = new URL(details.url);
        if (['https:', 'http:', 'mailto:'].includes(parsed.protocol)) {
          void openExternalWithConsent(win, details.url);
        }
      } catch (e) {
        logger.warn('window', 'setWindowOpenHandler: invalid URL', details.url, e);
      }
    }
    return { action: 'deny' };
  });

  installNavigationGuard(win);

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (loadFilePath) {
    void win.loadFile(loadFilePath);
  } else if (htmlFile) {
    if (is.dev && devUrl) void win.loadURL(`${devUrl}/${htmlFile}${hash ? `#${hash}` : ''}`);
    else void win.loadFile(join(__dirname, `../renderer/${htmlFile}`), hash ? { hash } : undefined);
  } else if (is.dev && devUrl) {
    void win.loadURL(hash ? `${devUrl}#${hash}` : devUrl);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined);
  }

  return win;
}
