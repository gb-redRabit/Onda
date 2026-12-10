import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { safeStorage } from 'electron';
import {
  encryptSecret,
  decryptSecret,
  encryptApiKeys,
  decryptApiKeys,
  encryptionStatus,
  SecretStorageUnavailableError,
  maskApiKeys,
  mergeApiKeys,
  __resetEncryptionStatusCache
} from '../settings/settings-crypto';

// Ten moduł to jedyne miejsce, któremu można zaufać w kwestii zapisanego klucza API, więc
// istotne jest zachowanie, gdy platforma nie potrafi szyfrować:
// wartość nie może w ogóle trafić na dysk, a użytkownik musi się o tym dowiedzieć.

vi.mock('electron', () => ({
  safeStorage: {
    isAsyncEncryptionAvailable: vi.fn(),
    encryptStringAsync: vi.fn(),
    decryptStringAsync: vi.fn(),
    getSelectedStorageBackend: vi.fn()
  }
}));

vi.mock('../../../shared/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }
}));

vi.mock('../../warnings', () => ({ recordWarning: vi.fn() }));

// `setPlatform` celowo zmienia globalny `process.platform`; bez przywrócenia
// kolejny plik testowy w tym samym workerze widzi platformę z ostatniego testu
// (np. `darwin`), co zmienia zachowanie produkcyjnych gałęzi.
const originalPlatform = process.platform;

afterEach(() => {
  Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
});

const PREFIX = 'onda-enc:v1:';
const PLAIN_PREFIX = 'onda-plain:v1:';

/** basic_text wyprowadza klucz ze stałej: dostępne, ale to nie ochrona. */
function setPlatform(opts: {
  available: boolean;
  platform?: NodeJS.Platform;
  backend?: string;
  backendThrows?: boolean;
  availableThrows?: boolean;
}) {
  vi.mocked(safeStorage.isAsyncEncryptionAvailable).mockImplementation(async () => {
    if (opts.availableThrows) throw new Error('boom');
    return opts.available;
  });
  vi.mocked(safeStorage.getSelectedStorageBackend).mockImplementation(() => {
    if (opts.backendThrows) throw new Error('no backend');
    return (opts.backend ?? 'basic_text') as never;
  });
  Object.defineProperty(process, 'platform', {
    value: opts.platform ?? 'win32',
    configurable: true
  });
  __resetEncryptionStatusCache();
}

describe('encryptionStatus', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => __resetEncryptionStatusCache());

  it('is strong on Windows and macOS, where the keychain is always used', async () => {
    setPlatform({ available: true, platform: 'win32' });
    await expect(encryptionStatus()).resolves.toBe('strong');
    setPlatform({ available: true, platform: 'darwin' });
    await expect(encryptionStatus()).resolves.toBe('strong');
  });

  it('is unavailable when Electron reports no encryption', async () => {
    setPlatform({ available: false });
    await expect(encryptionStatus()).resolves.toBe('unavailable');
  });

  it('is strong on Linux only with a real keyring', async () => {
    setPlatform({ available: true, platform: 'linux', backend: 'gnome_libsecret' });
    await expect(encryptionStatus()).resolves.toBe('strong');
    setPlatform({ available: true, platform: 'linux', backend: 'kwallet6' });
    await expect(encryptionStatus()).resolves.toBe('strong');
  });

  it('is weak on the Linux basic_text backend, even though it claims to encrypt', async () => {
    // To jest ten istotny przypadek: isAsyncEncryptionAvailable() zwraca true, więc
    // sprawdzenie boolowskie zgłosiłoby klucz jako chroniony, gdy nie jest.
    setPlatform({ available: true, platform: 'linux', backend: 'basic_text' });
    await expect(encryptionStatus()).resolves.toBe('weak');
  });

  it('is unavailable when the platform check itself throws', async () => {
    setPlatform({ available: true, availableThrows: true });
    await expect(encryptionStatus()).resolves.toBe('unavailable');
  });

  it('is unavailable when the Linux backend lookup throws', async () => {
    setPlatform({ available: true, platform: 'linux', backendThrows: true });
    await expect(encryptionStatus()).resolves.toBe('unavailable');
  });

  it('caches the answer, since the platform cannot change mid-process', async () => {
    setPlatform({ available: true, platform: 'linux', backend: 'basic_text' });
    await expect(encryptionStatus()).resolves.toBe('weak');
    setPlatformWithoutReset({ available: true, platform: 'linux', backend: 'gnome_libsecret' });
    await expect(encryptionStatus()).resolves.toBe('weak');
  });
});

function setPlatformWithoutReset(opts: { available: boolean; platform: string; backend: string }) {
  vi.mocked(safeStorage.isAsyncEncryptionAvailable).mockResolvedValue(opts.available);
  vi.mocked(safeStorage.getSelectedStorageBackend).mockReturnValue(opts.backend as never);
  Object.defineProperty(process, 'platform', { value: opts.platform, configurable: true });
}

describe('encryptSecret', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => __resetEncryptionStatusCache());

  it('refuses to write a secret when encryption is unavailable', async () => {
    setPlatform({ available: false });
    // Stary kod zwracał tu PLAIN_PREFIX + plain, co umieszczało klucz w
    // pliku ustawień jawnym tekstem i nikogo nie informowało.
    await expect(encryptSecret('sk-secret')).rejects.toBeInstanceOf(SecretStorageUnavailableError);
  });

  it('refuses when the Linux backend is too weak to count as protection', async () => {
    setPlatform({ available: true, platform: 'linux', backend: 'basic_text' });
    await expect(encryptSecret('sk-secret')).rejects.toBeInstanceOf(SecretStorageUnavailableError);
  });

  it('refuses when encryptStringAsync throws', async () => {
    setPlatform({ available: true, platform: 'linux', backend: 'gnome_libsecret' });
    vi.mocked(safeStorage.encryptStringAsync).mockRejectedValue(new Error('keychain locked'));
    await expect(encryptSecret('sk-secret')).rejects.toBeInstanceOf(SecretStorageUnavailableError);
  });

  it('encrypts and prefixes when a real keyring is present', async () => {
    setPlatform({ available: true, platform: 'linux', backend: 'gnome_libsecret' });
    vi.mocked(safeStorage.encryptStringAsync).mockResolvedValue(Buffer.from('cipher'));
    const stored = await encryptSecret('sk-secret');
    expect(stored).toBe(PREFIX + Buffer.from('cipher').toString('base64'));
    expect(stored).not.toContain('sk-secret');
  });

  it('passes an already-encrypted value through untouched', async () => {
    setPlatform({ available: false });
    const already = PREFIX + 'abc';
    // Zapis ustawień ponownie wysyła wartość, którą dostał; ponowne zaszyfrowanie
    // owinęłoby ją podwójnie.
    await expect(encryptSecret(already)).resolves.toBe(already);
  });
});

describe('decryptSecret', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => __resetEncryptionStatusCache());

  it('round-trips through the real keyring', async () => {
    setPlatform({ available: true, platform: 'win32' });
    vi.mocked(safeStorage.decryptStringAsync).mockResolvedValue({
      result: 'sk-secret',
      shouldReEncrypt: false
    });
    const stored = PREFIX + Buffer.from('cipher').toString('base64');
    await expect(decryptSecret(stored)).resolves.toBe('sk-secret');
  });

  it('asks again when the keychain was rotated', async () => {
    setPlatform({ available: true, platform: 'win32' });
    vi.mocked(safeStorage.decryptStringAsync)
      .mockResolvedValueOnce({ result: 'old', shouldReEncrypt: true })
      .mockResolvedValueOnce({ result: 'new', shouldReEncrypt: false });

    await expect(decryptSecret(PREFIX + 'cipher')).resolves.toBe('new');
    expect(safeStorage.decryptStringAsync).toHaveBeenCalledTimes(2);
  });

  it('still reads values written by older builds that stored plaintext', async () => {
    // Aktualizacja nie może zgubić klucza, który użytkownik już skonfigurował.
    setPlatform({ available: false });
    await expect(decryptSecret(PLAIN_PREFIX + 'sk-secret')).resolves.toBe('sk-secret');
  });

  it('keeps the stored value when decryption fails, rather than corrupting it', async () => {
    // Klucza zaszyfrowanego przez inny keychain systemu nie da się odczytać. Zwrócenie
    // szyfrogramu jest lepsze niż zwrócenie śmieci, które użytkownik zapisałby potem
    // nad swoim prawdziwym kluczem.
    setPlatform({ available: true, platform: 'win32' });
    vi.mocked(safeStorage.decryptStringAsync).mockRejectedValue(new Error('wrong keyring'));
    const stored = PREFIX + 'cipher';
    await expect(decryptSecret(stored)).resolves.toBe(stored);
  });

  it('passes an unprefixed value through', async () => {
    setPlatform({ available: true, platform: 'win32' });
    await expect(decryptSecret('sk-secret')).resolves.toBe('sk-secret');
  });
});

describe('api key collections', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => __resetEncryptionStatusCache());

  const keys = { keys: [{ id: 'a', name: 'YT', service: 'youtube', key: 'sk-1', isActive: true }] };

  it('refuses the whole collection when the platform cannot protect it', async () => {
    setPlatform({ available: false });
    await expect(encryptApiKeys(keys)).rejects.toBeInstanceOf(SecretStorageUnavailableError);
  });

  it('leaves the input untouched so a retry does not double-encrypt', async () => {
    setPlatform({ available: true, platform: 'win32' });
    vi.mocked(safeStorage.encryptStringAsync).mockResolvedValue(Buffer.from('c'));
    const out = await encryptApiKeys(keys);
    expect(keys.keys[0].key).toBe('sk-1');
    expect(out?.keys[0].key).not.toBe('sk-1');
  });

  it('passes undefined through both directions', async () => {
    setPlatform({ available: false });
    await expect(encryptApiKeys(undefined)).resolves.toBeUndefined();
    await expect(decryptApiKeys(undefined)).resolves.toBeUndefined();
  });

  it('reads a legacy plaintext collection back', async () => {
    setPlatform({ available: false });
    const legacy = { keys: [{ ...keys.keys[0], key: PLAIN_PREFIX + 'sk-1' }] };
    await expect(decryptApiKeys(legacy)).resolves.toMatchObject({
      keys: [{ key: 'sk-1' }]
    });
  });
});

describe('maskApiKeys', () => {
  it('passes an absent collection through', async () => {
    await expect(maskApiKeys(undefined)).resolves.toBeUndefined();
  });

  it('hides secrets and exposes only a short preview', async () => {
    await expect(maskApiKeys({ keys: [] } as never)).resolves.toEqual({ keys: [] });

    await expect(
      maskApiKeys({
        keys: [{ id: 'a', name: 'A', service: 'svc', key: 'onda-plain:v1:abcdef' }]
      } as never)
    ).resolves.toEqual({
      keys: [
        {
          id: 'a',
          name: 'A',
          service: 'svc',
          key: '',
          preview: 'abcd\u2026'
        }
      ]
    });
  });

  it('omits the preview for an empty stored secret', async () => {
    const result = await maskApiKeys({
      keys: [{ id: 'a', name: 'A', service: 'svc', key: 'onda-plain:v1:' }]
    } as never);

    expect(result?.keys[0]).toMatchObject({ key: '', preview: '' });
  });
});

describe('mergeApiKeys', () => {
  it('passes an absent incoming collection through', () => {
    expect(mergeApiKeys(undefined, undefined)).toBeUndefined();
  });

  it('keeps stored secrets for entries with an empty key', () => {
    const result = mergeApiKeys(
      {
        keys: [
          { id: 'a', name: 'A', service: 'svc', key: '', preview: 'abcd\u2026' },
          { id: 'b', name: 'B', service: 'svc', key: 'new-secret' }
        ]
      } as never,
      { keys: [{ id: 'a', name: 'A', service: 'svc', key: 'stored-secret' }] } as never
    );

    expect(result).toEqual({
      keys: [
        { id: 'a', name: 'A', service: 'svc', key: 'stored-secret' },
        { id: 'b', name: 'B', service: 'svc', key: 'new-secret' }
      ]
    });
  });

  it('uses empty keys when nothing is stored', () => {
    const result = mergeApiKeys(
      { keys: [{ id: 'a', name: 'A', service: 'svc', key: '' }] } as never,
      undefined
    );

    expect(result?.keys[0].key).toBe('');
  });

  it('defaults missing key lists to empty', () => {
    expect(mergeApiKeys({} as never, { keys: undefined } as never)).toEqual({ keys: [] });
  });
});

describe('api key collections without key lists', () => {
  it('defaults missing key arrays to empty', async () => {
    await expect(encryptApiKeys({} as never)).resolves.toEqual({ keys: [] });
    await expect(decryptApiKeys({} as never)).resolves.toEqual({ keys: [] });
    await expect(maskApiKeys({} as never)).resolves.toEqual({ keys: [] });
  });
});
