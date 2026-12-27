import { posix, win32 } from 'path';

export const WINDOWS_PROTECTED = [
  'windows',
  'windows\\system32',
  'windows\\syswow64',
  'windows\\assembly',
  'windows\\winsxs',
  'program files',
  'program files (x86)',
  'programdata',
  'boot',
  'recovery',
  '$recycle.bin',
  'system volume information',
  'perflogs',
  'config.msi'
];

/**
 * Katalogi POSIX, których utrata psuje system, plus pseudosystemy plików.
 * Przechowywane bez wiodącego separatora, aby wartość można było porównać
 * bezpośrednio z ciągiem segmentów ścieżki; sam korzeń obsługuje isFilesystemRoot.
 */
export const POSIX_PROTECTED = [
  'bin',
  'boot',
  'dev',
  'etc',
  'lib',
  'lib32',
  'lib64',
  'proc',
  'root',
  'run',
  'sbin',
  'srv',
  'sys',
  'usr',
  'var',
  'var/lib',
  'var/run',
  // macOS: `/etc` to symlink do `/private/etc`, a korzenie są kanonizowane
  // (`fs.realpath`) ZANIM trafią tu, więc sam wpis `etc` nigdy nie pasował na
  // macOS, przepuszczając przyznanie systemowej konfiguracji. Dodajemy tylko
  // `/private/etc` (a nie całe `/private/var`), bo `/private/var/folders` jest
  // katalogiem tymczasowym użytkownika, którego nie wolno blokować.
  'private/etc'
];

/** Niepuste segmenty ścieżki, z usuniętym wolumenem lub korzeniem. */
export function segmentsOf(target: string, platform: NodeJS.Platform): string[] {
  let normalized = platform === 'win32' ? win32.normalize(target) : posix.normalize(target);
  if (platform === 'win32') {
    // Zdejmij prefiks ścieżki rozszerzonej (`\\?\C:\Windows`,
    // `\\?\UNC\server\share`). Sam `\\?\Volume{GUID}\Windows` traktujemy jak
    // wolumen: pierwszy segment to identyfikator, reszta to ścieżka.
    if (/^\\\\\?\\unc\\/i.test(normalized)) {
      normalized = `\\\\${normalized.slice(8)}`;
    } else if (normalized.startsWith('\\\\?\\')) {
      normalized = normalized.slice(4);
    }
  }
  const parts = normalized.split(/[\\/]+/).filter(Boolean);
  if (platform === 'win32') {
    // Usuwa dysk (`C:`).
    if (parts.length && /^[a-z]:$/i.test(parts[0])) return parts.slice(1);
    // Dwa komponenty UNC usuwamy WYŁĄCZNIE dla prawdziwych ścieżek UNC
    // (`\\server\share`). Ścieżka root-relative (`\Windows\System32`) jest
    // absolutna w gramatyce Win32, ale nie ma serwera/udziału — wcześniej
    // traktowanie jej jak UNC ucinało `Windows` i omijało ochronę systemową.
    if (/^volume\{[^}]+\}$/i.test(parts[0] ?? '')) return parts.slice(1);
    if (normalized.startsWith('\\\\') && parts.length >= 2) return parts.slice(2);
    return parts;
  }
  return parts;
}

export function isAbsoluteFor(target: string, platform: NodeJS.Platform): boolean {
  return platform === 'win32' ? win32.isAbsolute(target) : posix.isAbsolute(target);
}

export function normalizeFor(target: string, platform: NodeJS.Platform): string {
  return platform === 'win32' ? win32.normalize(target).toLowerCase() : posix.normalize(target);
}
