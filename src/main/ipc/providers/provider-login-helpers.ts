import { session } from 'electron';
import type { BrowserWindow } from 'electron';
import { domainMatches, GDRIVE_DOMAINS } from './types';

// Metadane i pomocnicze reguly logowania providerow (partycje, domeny, cookies,
// User-Agent, seed sesji Google, odczyt tokenu z localStorage).

export const PROVIDER_LOGIN_PARTITION = 'persist:provider-login';
export function partitionFor(providerId: string): string {
  const safe = providerId.replace(/[^a-z0-9_-]/gi, '') || 'default';
  return `persist:provider-login-${safe}`;
}
export function providerLoginPartitions(): string[] {
  return [PROVIDER_LOGIN_PARTITION, ...Object.keys(LOGIN_META).map(partitionFor)];
}
export const LOGIN_POLL_MS = 1000;
export const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

export interface LoginMeta {
  url: string;
  domains: string[];
  sessionCookies: string[];
  // Niektóre serwisy (PikPak) trzymają sesję w localStorage, nie w cookies — klucz wpisu
  // z access_token (JSON). Gdy ustawione, odczytujemy token i wysyłamy `Authorization: Bearer`.
  authTokenKey?: string;
}

// Provider → strona logowania + domeny + nazwy cookies sesyjnych (do auto-detekcji końca logowania).
export const LOGIN_META: Record<string, LoginMeta> = {
  // PikPak: logowanie KONTEM (e-mail/telefon + hasło) — Google GSI jest blokowane przez
  // Google w oknie Electrona (embedded browser), więc kierujemy wprost na stronę logowania
  // hasłem, a nie na QR/Google.
  pikpak: {
    url: 'https://mypikpak.com/drive/account/password',
    domains: ['mypikpak.com', 'mypikpak.net'],
    sessionCookies: ['lt', 'token', 'sessionid', '__sign_session', 'webp'],
    authTokenKey: 'credentials_YUMx5nI8ZU8Ap8pm'
  },
  // Google Drive: logowanie Google (jak YouTube) — dla plików/folderów prywatnych.
  gdrive: {
    url: 'https://drive.google.com/',
    domains: GDRIVE_DOMAINS,
    sessionCookies: ['SID', 'HSID', '__Secure-1PSID', '__Secure-3PSID', 'SAPISID', 'APISID']
  }
};

export function filterDomainCookies(
  cookies: Electron.Cookie[],
  domains: string[]
): Electron.Cookie[] {
  return cookies.filter((c) => !!c.value && domains.some((d) => domainMatches(c.domain || '', d)));
}

export function hasSessionCookies(cookies: Electron.Cookie[], meta: LoginMeta): boolean {
  const domainCookies = filterDomainCookies(cookies, meta.domains);
  return domainCookies.some((c) => meta.sessionCookies.includes(c.name));
}

// Providery, których logowanie na stronie odbywa się przez Google (pełnostronicowe
// przekierowanie na accounts.google.com, jak przy YouTube). GSI/„Sign in with Google"
// jest blokowane przez Google w Electronie, więc dla tych providerów wstępnie (jeśli brak
// sesji Google) otwieramy pełnostronicowe logowanie Google, a potem stronę providera.
export const GOOGLE_LOGIN_PROVIDERS = new Set(['gdrive']);
const GOOGLE_SESSION_COOKIES = ['SID', 'HSID', '__Secure-1PSID', '__Secure-3PSID', 'SAPISID'];

// Domeny, na które może nawigować popup logowania. Provider-specific domains
// dochodzą z `meta.domains`; tutaj trzymamy wspólne strony logowania OAuth.
const LOGIN_POPUP_DOMAINS = [
  'google.com',
  'googleusercontent.com',
  'gstatic.com',
  'pikpak.com',
  'mypikpak.com',
  'mypikpak.net'
];

export function isAllowedLoginUrl(raw: string | undefined, domains: readonly string[]): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname.toLowerCase();
    return [...domains, ...LOGIN_POPUP_DOMAINS].some((domain) => domainMatches(host, domain));
  } catch {
    return false;
  }
}

export function hasGoogleSession(cookies: Electron.Cookie[]): boolean {
  return cookies.some(
    (c) =>
      !!c.value &&
      domainMatches(c.domain || '', 'google.com') &&
      GOOGLE_SESSION_COOKIES.includes(c.name)
  );
}

// Google/GSI odrzucają „wbudowane przeglądarki" po User-Agencie. Surowy UA Electrona
// zawiera token aplikacji (np. `onda/0.8.0`) i `Electron/…`, których normalna Chrome nie ma.
// Budujemy CZYSTY UA Chrome (pełnoprawna przeglądarka) — to udokumentowany sposób
// minimalizowania detekcji embedded browser (Electron: ses.setUserAgent / webContents.setUserAgent).
export function cleanChromeUserAgent(): string {
  const version = process.versions.chrome || '126.0.0.0';
  const platform =
    process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : process.platform === 'linux'
        ? 'X11; Linux x86_64'
        : 'Windows NT 10.0; Win64; x64';
  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`;
}

export async function seedGoogleSession(targetPartition: string): Promise<number> {
  try {
    const { getSessionCookies } = await import('../../youtube/youtube-auth-session');
    const cookies = await getSessionCookies();
    if (!cookies.length) return 0;
    const target = session.fromPartition(targetPartition);
    let copied = 0;
    for (const c of cookies) {
      const host = (c.domain || '').replace(/^\./, '');
      if (!c.name || !c.value || !host) continue;
      try {
        await target.cookies.set({
          url: `https://${host}${c.path || '/'}`,
          name: c.name,
          value: c.value,
          domain: c.domain,
          path: c.path || '/',
          secure: c.secure ?? true,
          httpOnly: c.httpOnly ?? false,
          sameSite: c.sameSite,
          ...(c.expirationDate ? { expirationDate: c.expirationDate } : {})
        });
        copied++;
      } catch {
        // pojedyncze cookie może zostać odrzucone (np. __Host- bez atrybutów)
      }
    }
    return copied;
  } catch {
    return 0;
  }
}

// Czyta access_token z localStorage okna logowania (PikPak trzyma tam sesję, nie w cookies).
export async function readAuthToken(
  win: BrowserWindow,
  key: string,
  domains: readonly string[]
): Promise<{ accessToken: string; refreshToken: string }> {
  try {
    if (!isAllowedLoginUrl(win.webContents.getURL(), domains)) {
      return { accessToken: '', refreshToken: '' };
    }
    const raw = (await win.webContents.executeJavaScript(
      `(() => { try { return localStorage.getItem(${JSON.stringify(key)}) || ''; } catch (e) { return ''; } })()`
    )) as string;
    if (!raw) return { accessToken: '', refreshToken: '' };
    const obj = JSON.parse(raw) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: string;
    };
    const refreshToken = obj?.refresh_token || '';
    const accessToken = obj?.access_token || '';
    if (!accessToken) return { accessToken: '', refreshToken };
    if (obj.expires_at) {
      const exp = Date.parse(obj.expires_at);
      if (Number.isFinite(exp) && exp < Date.now()) return { accessToken: '', refreshToken };
    }
    return { accessToken, refreshToken };
  } catch {
    return { accessToken: '', refreshToken: '' };
  }
}
