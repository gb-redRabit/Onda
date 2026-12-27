import { join } from 'path';
import type { WindowFactoryOptions } from '../windows/window-factory';
import { pipWindowIcon } from './pip-icon';

/** Builds the native window options for the audio PiP window (without showing it). */
export function buildAudioPipWindowOptions(
  size: { width: number; height: number },
  onClosed: () => void
): WindowFactoryOptions {
  return {
    width: size.width,
    height: size.height,
    show: false,
    alwaysOnTop: true,
    frame: false,
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    transparent: true,
    backgroundColor: '#00000000',
    // Systemowy blur tła jak w oknie głównym — sam CSS backdrop-filter
    // w przezroczystym oknie nie ma czego blurrować.
    ...(process.platform === 'win32' ? { backgroundMaterial: 'acrylic' as const } : {}),
    ...(process.platform === 'darwin'
      ? { vibrancy: 'sidebar' as const, visualEffectState: 'active' as const }
      : {}),
    icon: pipWindowIcon(),
    webPreferences: { preload: join(__dirname, '../preload/audio-pip.js') },
    htmlFile: 'audio-pip.html',
    // Pokazywane na żądanie przez managera, nigdy przy ładowaniu.
    autoShow: false,
    onClosed: () => {
      onClosed();
    }
  };
}
