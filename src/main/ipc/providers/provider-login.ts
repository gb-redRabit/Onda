import { app, BrowserWindow, session } from 'electron';
import { logger } from '../../../shared/logger';
import { pipWindowIcon } from '../../pip/pip-icon';
import { setProviderCookie, setProviderRefresh, setProviderToken } from './provider-credentials';
import { confirmEmbeddedGoogleLogin } from '../../utils/google-login-warning';
import {
  GOOGLE_LOGIN_PROVIDERS,
  LOGIN_META,
  LOGIN_POLL_MS,
  LOGIN_TIMEOUT_MS,
  cleanChromeUserAgent,
  filterDomainCookies,
  hasGoogleSession,
  hasSessionCookies,
  isAllowedLoginUrl,
  partitionFor,
  readAuthToken,
  seedGoogleSession
} from './provider-login-helpers';

export { PROVIDER_LOGIN_PARTITION, providerLoginPartitions } from './provider-login-helpers';

// Import cookie przez wbudowane okno logowania (wzorzec z youtube-auth).
// Petla pollingu sprawdza obecnosc cookies sesyjnych danego serwisu i po zalogowaniu
// automatycznie zapisuje cookie (szyfrowane przez safeStorage) oraz zamyka okno.

export function listLoginProviderIds(): string[] {
  return Object.keys(LOGIN_META);
}

let loginWindow: BrowserWindow | null = null;

export function closeProviderLoginWindow(): void {
  if (loginWindow && !loginWindow.isDestroyed()) {
    loginWindow.close();
  }
  loginWindow = null;
}

export async function startProviderLogin(providerId: string): Promise<{
  success: boolean;
  canceled?: boolean;
  error?: string;
}> {
  const meta = LOGIN_META[providerId];
  if (!meta) return { success: false, error: 'Logowanie nieobsługiwane dla tego providera' };
  const partition = partitionFor(providerId);
  if (loginWindow && !loginWindow.isDestroyed()) {
    loginWindow.focus();
    return { success: false, canceled: true, error: 'Okno logowania już otwarte' };
  }

  // Google Drive loguje się przez accounts.google.com w embedded Chromium —
  // passkeys/Windows Hello nie zadziałają, więc ostrzegamy przed otwarciem okna.
  if (GOOGLE_LOGIN_PROVIDERS.has(providerId) && !confirmEmbeddedGoogleLogin()) {
    return { success: false, canceled: true };
  }

  const win = new BrowserWindow({
    width: 960,
    height: 720,
    autoHideMenuBar: true,
    title: `${providerId.toUpperCase()} — Logowanie`,
    // Ciemne tło zgodne z aplikacją (unika białego błysku); ikona aplikacji zamiast Electrona.
    backgroundColor: '#0f0f17',
    icon: pipWindowIcon(),
    show: false,
    webPreferences: {
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  loginWindow = win;
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.show();
  });

  let closed = false;
  const closedPromise = new Promise<void>((resolve) => {
    win.once('closed', () => {
      closed = true;
      if (loginWindow === win) loginWindow = null;
      resolve();
    });
  });

  // Ustaw czysty UA Chrome na sesji logowania i w oknie (Google/GSI odrzuca UA Electrona).
  const ua = cleanChromeUserAgent();
  try {
    session.fromPartition(partition).setUserAgent(ua);
  } catch {
    /* ignoruj */
  }
  try {
    win.webContents.setUserAgent(ua);
  } catch {
    /* ignoruj */
  }

  // Strony logowania mogą otwierać POPUP (np. okno OAuth/„Continue with…"). Blokada
  // popupów (`action:'deny'`) sprawiała, że taki przycisk nic nie robi — dlatego pozwalamy
  // na popup i trzymamy go w tej samej partycji, żeby jego cookies też zostały zebrane.
  const popups = new Set<BrowserWindow>();
  const authSession = session.fromPartition(partition);
  const onWindowCreated = (_event: Electron.Event, created: BrowserWindow): void => {
    if (created === win) return;
    // `browser-window-created` jest globalne: bez filtra okno eksploratora,
    // narzędzi czy PiP zostałoby uznane za popup logowania, dostało obcy UA
    // i blokowało zakończenie logowania do 5 minut.
    if (created.webContents.session !== authSession) return;
    popups.add(created);
    try {
      if (ua) created.webContents.setUserAgent(ua);
    } catch {
      /* ignoruj */
    }
  };
  app.on('browser-window-created', onWindowCreated);
  win.webContents.setWindowOpenHandler((details) => {
    if (!isAllowedLoginUrl(details.url, meta.domains)) {
      logger.warn('providers', `blocked login popup to ${details.url}`);
      return { action: 'deny' };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        webPreferences: {
          partition,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false
        }
      }
    };
  });

  const cleanupWindowTracking = (): void => {
    app.removeListener('browser-window-created', onWindowCreated);
  };
  const remainingPopups = (): BrowserWindow[] => [...popups].filter((bw) => !bw.isDestroyed());

  // Dla providerów logujących przez Google (Drive): jeśli mamy już sesję Google z logowania
  // YouTube, kopiujemy ją do partycji logowania. Gdy sesji nie ma, otwieramy najpierw
  // PEŁNOSTRONICOWE logowanie Google (działa w Electronie jak przy YouTube), a po zalogowaniu
  // automatycznie przechodzimy do strony providera.
  let startUrl = meta.url;
  let needsGoogleFirst = false;
  if (GOOGLE_LOGIN_PROVIDERS.has(providerId)) {
    const copied = await seedGoogleSession(partition);
    if (copied > 0) {
      logger.info('providers', `seeded ${copied} Google cookies for ${providerId} login`);
    } else {
      startUrl = 'https://accounts.google.com/';
      needsGoogleFirst = true;
    }
  }
  let advancedToProvider = !needsGoogleFirst;

  void win.loadURL(startUrl).catch((e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes('ERR_ABORTED')) {
      logger.warn('providers', 'login window load failed', msg);
    }
  });
  // Pętla pollingu (jak w youtube-auth): gdy pojawią się cookies sesyjne, zamknij okno
  // automatycznie; jeśli użytkownik zamknie okno wcześniej, wyjdź natychmiast. Podczas
  // logowania w popupie (Google) NIE zamykamy okna głównego — czekamy na zakończenie.
  const startedAt = Date.now();
  let stableCount = 0;
  let tokenCaptured = false;
  while (!closed && !win.isDestroyed()) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, LOGIN_POLL_MS);
      void closedPromise.then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
    if (closed || win.isDestroyed()) break;

    if (Date.now() - startedAt > LOGIN_TIMEOUT_MS) {
      for (const bw of remainingPopups()) bw.destroy();
      if (!win.isDestroyed()) win.close();
      cleanupWindowTracking();
      return { success: false, error: 'Przekroczono czas logowania' };
    }

    if (remainingPopups().length > 0) {
      stableCount = 0;
      continue;
    }

    // PikPak i podobne: sesja w localStorage (access_token), nie w cookies.
    if (meta.authTokenKey) {
      const { accessToken, refreshToken } = await readAuthToken(
        win,
        meta.authTokenKey,
        meta.domains
      );
      if (accessToken) {
        await setProviderToken(providerId, accessToken);
        if (refreshToken) await setProviderRefresh(providerId, refreshToken);
        tokenCaptured = true;
        stableCount++;
        if (stableCount >= 2) {
          win.close();
          break;
        }
        continue;
      }
    }

    try {
      const current = await session.fromPartition(partition).cookies.get({});
      // Po zalogowaniu do Google (faza wstępna) przejdź do strony providera.
      if (!advancedToProvider && hasGoogleSession(current)) {
        advancedToProvider = true;
        void win.loadURL(meta.url).catch(() => {
          /* ignoruj */
        });
        continue;
      }
      if (hasSessionCookies(current, meta)) {
        stableCount++;
        if (stableCount >= 2) {
          win.close();
          break;
        }
      } else {
        stableCount = 0;
      }
    } catch {
      /* przejściowy błąd odczytu */
    }
  }

  // Po zamknięciu okna głównego poczekaj na ewentualne popupy (logowanie Google), ale nie
  // dłużej niż pozostały limit czasu logowania.
  const left = remainingPopups();
  if (left.length) {
    const remainingMs = Math.max(0, LOGIN_TIMEOUT_MS - (Date.now() - startedAt));
    await Promise.race([
      Promise.all(
        left.map(
          (bw) =>
            new Promise<void>((resolve) => {
              if (bw.isDestroyed()) resolve();
              else bw.once('closed', () => resolve());
            })
        )
      ),
      new Promise<void>((resolve) => setTimeout(resolve, remainingMs))
    ]);
  }
  cleanupWindowTracking();

  // Provider tokenowy (PikPak): sukces zależy od zapisanego tokenu, nie od cookies.
  if (meta.authTokenKey && tokenCaptured) return { success: true };

  let cookies: Electron.Cookie[] = [];
  try {
    cookies = await session.fromPartition(partition).cookies.get({});
  } catch (e) {
    logger.warn('providers', 'reading login cookies failed', e);
  }
  const filtered = filterDomainCookies(cookies, meta.domains);
  if (!filtered.length) return { success: false, canceled: true };

  const header = filtered.map((c) => `${c.name}=${c.value}`).join('; ');
  const ok = await setProviderCookie(providerId, header);
  return ok
    ? { success: true }
    : { success: false, error: 'Nie udało się zapisać cookie (brak keyringu)' };
}
