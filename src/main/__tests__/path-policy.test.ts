import { describe, expect, it } from 'vitest';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  isAllowedExternalMediaRoot,
  isFilesystemRoot,
  isProtectedDestructivePath,
  isProtectedLibraryRoot,
  isProtectedPath,
  isPersistencePath,
  isSensitivePath,
  isSystemTempPath,
  isUserProfileRoot,
  isWithinRoot,
  parentOf,
  protectedPathReason
} from '../path-policy';

describe('isFilesystemRoot', () => {
  it('recognises Windows drive roots and UNC share roots', () => {
    expect(isFilesystemRoot('C:\\', 'win32')).toBe(true);
    expect(isFilesystemRoot('C:', 'win32')).toBe(true);
    expect(isFilesystemRoot('d:\\', 'win32')).toBe(true);
    expect(isFilesystemRoot('\\\\server\\share', 'win32')).toBe(true);
    expect(isFilesystemRoot('\\\\server\\share\\', 'win32')).toBe(true);
  });

  it('recognises POSIX roots and leaves ordinary directories alone', () => {
    expect(isFilesystemRoot('/', 'linux')).toBe(true);
    expect(isFilesystemRoot('/home/user', 'linux')).toBe(false);
    expect(isFilesystemRoot('C:\\Users\\user', 'win32')).toBe(false);
    expect(isFilesystemRoot('relative', 'win32')).toBe(false);
  });
});

describe('isProtectedLibraryRoot', () => {
  it('allows ordinary top-level drive folders', () => {
    expect(isProtectedLibraryRoot('D:\\Wideo', 'win32')).toBe(false);
    expect(isProtectedLibraryRoot('D:\\Muzyka', 'win32')).toBe(false);
    expect(isProtectedLibraryRoot('C:\\Users\\u\\Music', 'win32')).toBe(false);
    expect(isProtectedLibraryRoot('/Volumes/Media', 'darwin')).toBe(false);
    expect(isProtectedLibraryRoot('/home/u/music', 'linux')).toBe(false);
  });

  it('blocks volume roots, system directories and profile containers', () => {
    expect(isProtectedLibraryRoot('D:\\', 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('C:\\Windows', 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('C:\\Users', 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('C:\\Users\\u', 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('\\\\server\\share', 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('/etc', 'linux')).toBe(true);
    expect(isProtectedLibraryRoot('/home', 'linux')).toBe(true);
    expect(isProtectedLibraryRoot('/mnt', 'linux')).toBe(true);
    expect(isProtectedLibraryRoot('/Users', 'darwin')).toBe(true);
    expect(isProtectedLibraryRoot('/Users/u', 'darwin')).toBe(true);
    expect(isProtectedLibraryRoot('/private', 'darwin')).toBe(true);
  });

  it('allows children of POSIX containers and rejects invalid input', () => {
    expect(isProtectedLibraryRoot('/media/u/disk', 'linux')).toBe(false);
    expect(isProtectedLibraryRoot('\\\\server\\share\\Media', 'win32')).toBe(false);
    expect(isProtectedLibraryRoot(null, 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('', 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('relative', 'win32')).toBe(true);
    expect(isProtectedLibraryRoot('C:\\bad\0path', 'win32')).toBe(true);
  });
});

describe('protectedPathReason', () => {
  it('refuses a volume root and anything sitting directly in one', () => {
    // `C:\` i `C:\Users` pociągają za sobą każdy profil użytkownika.
    expect(protectedPathReason('C:\\', 'win32')).toBe('root');
    expect(protectedPathReason('C:\\Users', 'win32')).toBe('system');
    expect(protectedPathReason('D:\\', 'win32')).toBe('root');
    expect(protectedPathReason('\\\\server\\share', 'win32')).toBe('root');
    expect(protectedPathReason('/', 'linux')).toBe('root');
    expect(protectedPathReason('/home', 'linux')).toBe('system');
  });

  it('refuses system directories and the shell homes', () => {
    expect(protectedPathReason('C:\\Windows', 'win32')).toBe('system');
    expect(protectedPathReason('C:\\Windows\\System32', 'win32')).toBe('system');
    expect(protectedPathReason('C:\\Program Files\\Onda', 'win32')).toBe('system');
    expect(protectedPathReason('C:\\$Recycle.Bin', 'win32')).toBe('system');
    expect(protectedPathReason('/etc', 'linux')).toBe('system');
    expect(protectedPathReason('/etc/ssh', 'linux')).toBe('system');
    expect(protectedPathReason('/usr', 'linux')).toBe('system');
    expect(protectedPathReason('/proc', 'linux')).toBe('system');
  });

  it('matches system directories case-insensitively on Windows', () => {
    expect(protectedPathReason('c:\\windows\\system32', 'win32')).toBe('system');
    expect(protectedPathReason('C:\\WINDOWS', 'win32')).toBe('system');
  });

  it('refuses the canonical macOS system dir but keeps the temp dir grantable', () => {
    // macOS kanonizuje `/etc` do `/private/etc` (realpath przed sprawdzeniem),
    // więc ochrona musi rozpoznać formę sprywatyzowaną.
    expect(protectedPathReason('/private/etc', 'darwin')).toBe('system');
    expect(protectedPathReason('/private/etc/ssh/sshd_config', 'darwin')).toBe('system');
    // `/private/var/folders` to katalog tymczasowy użytkownika — nie wolno go blokować.
    expect(protectedPathReason('/private/var/folders/tmp/x', 'darwin')).toBeNull();
    // `os.tmpdir()` zwraca formę bez `private` — ta też musi przechodzić.
    expect(protectedPathReason('/var/folders/n6/tmp/onda-tags/song.mp3', 'darwin')).toBeNull();
  });

  it('refuses a path that continues into a protected directory', () => {
    expect(protectedPathReason('C:\\Windows.old\\keep', 'win32')).toBeNull();
    expect(protectedPathReason('C:\\Windows\\System32\\drivers\\etc\\hosts', 'win32')).toBe(
      'system'
    );
    expect(protectedPathReason('/etc/ssh/sshd_config', 'linux')).toBe('system');
  });

  it('treats root-relative Windows paths as absolute, not UNC shares', () => {
    // `\Windows\System32\...` jest absolutna w gramatyce Win32, ale nie ma
    // serwera/udziału. Wcześniej segmenty były obcinane jak dla UNC, przez co
    // ochrona systemowa widziała tylko `drivers/etc/hosts`.
    expect(protectedPathReason('\\Windows\\System32\\drivers\\etc\\hosts', 'win32')).toBe('system');
    expect(protectedPathReason('\\Windows', 'win32')).toBe('system');
    expect(protectedPathReason('\\Program Files\\Onda\\x.exe', 'win32')).toBe('system');
  });

  it('unwraps extended-length Windows paths before checking protection', () => {
    expect(protectedPathReason('\\\\?\\C:\\Windows\\System32', 'win32')).toBe('system');
    expect(protectedPathReason('\\\\?\\UNC\\server\\share\\Windows', 'win32')).toBe('system');
  });

  it('allows ordinary user content', () => {
    expect(protectedPathReason('C:\\Users\\u\\Music', 'win32')).toBeNull();
    expect(protectedPathReason('C:\\Users\\u\\Windows.old', 'win32')).toBeNull();
    expect(protectedPathReason('/home/u/music', 'linux')).toBeNull();
    expect(protectedPathReason('/home/u/etc/notes.txt', 'linux')).toBeNull();
    expect(protectedPathReason('/Volumes/Media/films.mkv', 'linux')).toBeNull();
    expect(protectedPathReason('C:\\Users\\u\\system', 'win32')).toBeNull();
    expect(protectedPathReason('C:\\Users\\u\\bin\\tool.exe', 'win32')).toBeNull();
  });

  it('evaluates the policy for the requested platform, not the host one', () => {
    // `C:\Windows` nie jest absolutną ścieżką POSIX, więc na Linux jest odrzucana
    // od razu, a nie dopasowywana do listy systemowej POSIX.
    expect(protectedPathReason('C:\\Windows', 'linux')).toBe('invalid');
    // Na Windows wiodący `/` jest absolutny (rozwiązuje się względem bieżącego
    // dysku), więc obowiązuje lista Windows i `/etc` nie jest tam specjalne.
    expect(protectedPathReason('/etc/passwd', 'win32')).toBeNull();
    expect(protectedPathReason('/etc/passwd', 'linux')).toBe('system');
  });

  it('rejects non-strings, empty values, traversal and NUL bytes', () => {
    expect(protectedPathReason(null)).toBe('invalid');
    expect(protectedPathReason(123)).toBe('invalid');
    expect(protectedPathReason('')).toBe('invalid');
    expect(protectedPathReason('relative/path')).toBe('invalid');
    expect(protectedPathReason('C:\\a\0b')).toBe('invalid');
  });

  it('exposes a boolean wrapper for the handlers', () => {
    expect(isProtectedPath('C:\\Windows', 'win32')).toBe(true);
    expect(isProtectedPath('C:\\Users\\u\\Music', 'win32')).toBe(false);
  });

  it('recognises the user profile root itself without blocking its contents', () => {
    expect(isUserProfileRoot('C:\\Users\\u', 'win32')).toBe(true);
    expect(isUserProfileRoot('C:\\Users\\u\\', 'win32')).toBe(true);
    expect(isUserProfileRoot('C:\\Users\\u\\Music', 'win32')).toBe(false);
    expect(isUserProfileRoot('/home/u', 'linux')).toBe(true);
    expect(isUserProfileRoot('/home/u/music', 'linux')).toBe(false);
    expect(isUserProfileRoot('/Users/u', 'darwin')).toBe(true);
    expect(isUserProfileRoot('relative', 'linux')).toBe(false);
  });

  it('blocks the profile root and extra app roots for destructive operations', () => {
    expect(isProtectedDestructivePath('C:\\Users\\u', 'win32')).toBe(true);
    expect(
      isProtectedDestructivePath('C:\\Users\\u\\AppData', 'win32', ['C:\\Users\\u\\AppData'])
    ).toBe(true);
    expect(
      isProtectedDestructivePath('C:\\Users\\u\\AppData\\Roaming\\onda', 'win32', [
        'C:\\Users\\u\\AppData\\Roaming\\onda'
      ])
    ).toBe(true);
    expect(isProtectedDestructivePath('C:\\Users\\u\\Music\\song.mp3', 'win32')).toBe(false);
    expect(isProtectedDestructivePath('/home/u', 'linux')).toBe(true);
    expect(isProtectedDestructivePath('/home/u/music/song.mp3', 'linux')).toBe(false);
  });

  it('allows user-owned files under AppData (mutating handlers must not use isSensitivePath)', () => {
    // `isSensitivePath` (AppData) dotyczy przyznawania dostępu mediów, nie prawa do
    // zmiany nazwy/tagów. Mutujące handlery opierają się na `isProtectedPath`, więc
    // pliki tymczasowe użytkownika muszą przechodzić.
    expect(isProtectedPath('C:\\Users\\u\\AppData\\Local\\Temp\\onda\\a.mp3', 'win32')).toBe(false);
    expect(isSensitivePath('C:\\Users\\u\\AppData\\Local\\Temp\\onda\\a.mp3', 'win32')).toBe(true);
  });
});

describe('isSensitivePath', () => {
  it('flags credential, config and browser-profile directories', () => {
    expect(isSensitivePath('C:\\Users\\u\\.ssh\\id_rsa', 'win32')).toBe(true);
    expect(isSensitivePath('C:\\Users\\u\\AppData\\Roaming', 'win32')).toBe(true);
    expect(isSensitivePath('/home/u/.aws/credentials', 'linux')).toBe(true);
    expect(isSensitivePath('/home/u/.config/app/x.mp3', 'linux')).toBe(true);
  });

  it('does not flag ordinary media folders', () => {
    expect(isSensitivePath('C:\\Users\\u\\Music\\song.mp3', 'win32')).toBe(false);
    expect(isSensitivePath('/home/u/Music/song.mp3', 'linux')).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isSensitivePath(null)).toBe(false);
    expect(isSensitivePath(123)).toBe(false);
  });
});

describe('isSystemTempPath', () => {
  it('accepts files inside the OS temp dir', () => {
    expect(isSystemTempPath(join(tmpdir(), 'onda', 'preview.webm'))).toBe(true);
    // Na Windows temp leży pod AppData (segment wrażliwy), ale grant mediów
    // ma dla niego wyjątek; na Linuksie/macOS nie ma tam wrażliwych segmentów.
    if (process.platform === 'win32') {
      expect(isSensitivePath(join(tmpdir(), 'onda', 'preview.webm'))).toBe(true);
    }
  });

  it('accepts a CI temp root from RUNNER_TEMP/TMPDIR', () => {
    const old = process.env.RUNNER_TEMP;
    const ciTemp = join(tmpdir(), 'onda-ci-temp');
    process.env.RUNNER_TEMP = ciTemp;
    try {
      expect(isSystemTempPath(join(ciTemp, 'subtitle.srt'))).toBe(true);
    } finally {
      if (old === undefined) delete process.env.RUNNER_TEMP;
      else process.env.RUNNER_TEMP = old;
    }
  });

  it('rejects paths outside the temp dir', () => {
    expect(isSystemTempPath(join(tmpdir(), '..', 'elsewhere', 'preview.webm'))).toBe(false);
    expect(isSystemTempPath('C:\\Users\\u\\Music\\song.mp3')).toBe(false);
    expect(isSystemTempPath(null)).toBe(false);
  });
});

describe('isAllowedExternalMediaRoot', () => {
  it('allows normal folders and temp, but not sensitive profile roots', () => {
    expect(isAllowedExternalMediaRoot('C:\\Users\\u\\Music', 'win32')).toBe(true);
    expect(isAllowedExternalMediaRoot(join(tmpdir(), 'onda'), process.platform)).toBe(true);
    expect(isAllowedExternalMediaRoot('C:\\Users\\u\\.ssh', 'win32')).toBe(false);
    expect(isAllowedExternalMediaRoot('/home/u/.config', 'linux')).toBe(false);
  });
});

describe('parentOf', () => {
  it('returns the containing directory for both separators', () => {
    expect(parentOf('C:\\Users\\u\\file.mp3')).toBe('C:\\Users\\u');
    expect(parentOf('/home/u/file.mp3')).toBe('/home/u');
  });

  it('returns null when there is no usable parent', () => {
    expect(parentOf('file.mp3')).toBeNull();
    expect(parentOf('/file.mp3')).toBeNull();
  });
});

describe('isWithinRoot', () => {
  it('matches the root itself and any descendant', () => {
    expect(isWithinRoot('C:\\Users\\u\\Onda\\bin\\ffmpeg.exe', 'C:\\Users\\u\\Onda', 'win32')).toBe(
      true
    );
    expect(isWithinRoot('C:\\Users\\u\\Onda', 'C:\\Users\\u\\Onda', 'win32')).toBe(true);
    expect(isWithinRoot('C:\\Users\\u\\Onda\\bin', 'C:\\Users\\u\\Onda\\', 'win32')).toBe(true);
    expect(isWithinRoot('/home/u/.config/onda/plugins', '/home/u/.config/onda', 'linux')).toBe(
      true
    );
  });

  it('does not match siblings that share a prefix', () => {
    expect(isWithinRoot('C:\\Users\\u\\Onda2\\bin', 'C:\\Users\\u\\Onda', 'win32')).toBe(false);
    expect(isWithinRoot('/home/u/onda2', '/home/u/onda', 'linux')).toBe(false);
  });

  it('ignores case on Windows and requires absolute paths', () => {
    expect(isWithinRoot('c:\\users\\u\\onda\\bin', 'C:\\Users\\u\\Onda', 'win32')).toBe(true);
    expect(isWithinRoot('relative/bin', 'C:\\Users\\u\\Onda', 'win32')).toBe(false);
    expect(isWithinRoot('/home/u/onda/bin', 'C:\\Users\\u\\Onda', 'win32')).toBe(false);
    expect(isWithinRoot(null, '/home/u', 'linux')).toBe(false);
    expect(isWithinRoot('/home/u', null, 'linux')).toBe(false);
    expect(isWithinRoot('', '', 'linux')).toBe(false);
    expect(isWithinRoot('/tmp', '/', 'linux')).toBe(false);
  });
});

describe('path policy edges', () => {
  it('ignores invalid filesystem root inputs', () => {
    expect(isFilesystemRoot(null as never)).toBe(false);
    expect(isFilesystemRoot('' as never)).toBe(false);
    expect(isFilesystemRoot(42 as never)).toBe(false);
  });

  it('handles short unc segments as a profile root miss', () => {
    expect(isUserProfileRoot('\\\\server', 'win32')).toBe(false);
    expect(isUserProfileRoot('//server/share/deep', 'win32')).toBe(false);
  });

  it('ignores invalid profile root inputs', () => {
    expect(isUserProfileRoot(null, 'win32')).toBe(false);
    expect(isUserProfileRoot('', 'linux')).toBe(false);
    expect(isUserProfileRoot('/home/\0user', 'linux')).toBe(false);
  });

  it('protects system paths and ignores invalid destructive targets', () => {
    expect(isProtectedDestructivePath('/etc/passwd', 'linux')).toBe(true);
    expect(isProtectedDestructivePath('/home/user', 'linux')).toBe(true);
    expect(isProtectedDestructivePath(null, 'linux')).toBe(true);
    expect(isProtectedDestructivePath(42 as never, 'linux')).toBe(true);
  });

  it('matches only valid extra roots', () => {
    expect(
      isProtectedDestructivePath('C:/custom/app', 'win32', ['', 5 as never, 'C:/custom/app/'])
    ).toBe(true);
    expect(
      isProtectedDestructivePath('C:/custom/other', 'win32', ['', 5 as never, 'C:/custom/app'])
    ).toBe(false);
  });
});

describe('isPersistencePath', () => {
  it('detects Windows Startup, macOS LaunchAgents and Linux autostart', () => {
    expect(
      isPersistencePath(
        'C:\\Users\\me\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup',
        'win32'
      )
    ).toBe(true);
    expect(isPersistencePath('/Users/me/Library/LaunchAgents', 'darwin')).toBe(true);
    expect(isPersistencePath('/Users/me/Library/LaunchDaemons', 'darwin')).toBe(true);
    expect(isPersistencePath('/home/me/.config/autostart', 'linux')).toBe(true);
  });

  it('does not flag normal media folders', () => {
    expect(isPersistencePath('/home/me/Music', 'linux')).toBe(false);
    expect(isPersistencePath('C:\\Users\\me\\Music', 'win32')).toBe(false);
    expect(isPersistencePath(null, 'linux')).toBe(false);
  });
});
