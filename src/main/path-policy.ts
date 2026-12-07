import { posix, win32 } from 'path';
import { tmpdir } from 'os';
import { realpathSync } from 'fs';

// Destrukcyjne handlery fs IPC (delete / move / copy / mkdir) działają z pełnymi
// uprawnieniami użytkownika, a renderer jest jedyną rzeczą między przejętą
// stroną a `rm -rf`. Zamiast polegać na oknie potwierdzenia UI, proces główny
// odrzuca od razu niewielki zbiór ścieżek: korzeń wolumenu i wszystko
// bezpośrednio w nim, a także katalogi systemowe. Żadna z nich nie jest
// uzasadnionym celem usunięcia lub przeniesienia z odtwarzacza mediów, a ich
// utrata nie jest odwracalna.
//
// Każda funkcja przyjmuje jawny `platform`, aby politykę można było testować na
// jednym hoście; `path.isAbsolute` kieruje się platformą hosta i nie nadaje się
// do tego.

export type ProtectedPathReason = 'root' | 'system' | 'invalid';

/** Katalogi Windows, których utrata psuje system, plus własne katalogi domowe powłoki. */
const WINDOWS_PROTECTED = [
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
const POSIX_PROTECTED = [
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
function segmentsOf(target: string, platform: NodeJS.Platform): string[] {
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

function isAbsoluteFor(target: string, platform: NodeJS.Platform): boolean {
  return platform === 'win32' ? win32.isAbsolute(target) : posix.isAbsolute(target);
}

function normalizeFor(target: string, platform: NodeJS.Platform): string {
  return platform === 'win32' ? win32.normalize(target).toLowerCase() : posix.normalize(target);
}

/** True, gdy `target` jest korzeniem wolumenu: `C:\`, `C:`, `\\server\share`, `/`. */
export function isFilesystemRoot(
  target: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || !target) return false;
  if (platform === 'win32') {
    // `C:` jest względne wobec dysku — rozwiązuje się względem bieżącego katalogu
    // tego dysku, więc nie jest ścieżką absolutną, ale nadal nazywa korzeń.
    if (/^[a-z]:\\?$/i.test(target)) return true;
    if (!win32.isAbsolute(target)) return false;
    // Korzeń udziału UNC nie ma potomka po nazwie udziału.
    return /^\\\\[^\\]+\\[^\\]+\\?$/.test(target);
  }
  if (!posix.isAbsolute(target)) return false;
  return posix.normalize(target) === '/';
}

/**
 * Odrzuca ścieżki, które nigdy nie mogą być celem usunięcia, przeniesienia
 * ani utworzenia bezpośrednio pod nimi. Zwraca powód lub null, gdy ścieżka jest dozwolona.
 */
export function protectedPathReason(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): ProtectedPathReason | null {
  if (typeof target !== 'string' || !target || target.includes('\0')) return 'invalid';
  // `C:` nazywa korzeń wolumenu mimo bycia względnym wobec dysku, więc test
  // korzenia wykonuje się przed testem ścieżki absolutnej.
  if (isFilesystemRoot(target, platform)) return 'root';
  if (!isAbsoluteFor(target, platform)) return 'invalid';

  const list = platform === 'win32' ? WINDOWS_PROTECTED : POSIX_PROTECTED;
  const segments = segmentsOf(normalizeFor(target, platform), platform);
  const joiner = platform === 'win32' ? '\\' : '/';

  // Wszystko leżące bezpośrednio w korzeniu wolumenu (`C:\Users`, `/home`) zabiera
  // ze sobą dane użytkownika całego dysku, więc jest odrzucane razem z korzeniem.
  if (segments.length <= 1) return 'system';

  // macOS: `/var/folders` (oraz kanoniczne `/private/var/folders`) to katalog
  // tymczasowy użytkownika, a `os.tmpdir()` zwraca formę BEZ `private`. Bez tego
  // wyjątku wpis `var` z listy POSIX fałszywie blokował pliki tymczasowe.
  if (platform === 'darwin') {
    const joinedTempPath = segments.join(joiner);
    if (
      joinedTempPath === 'var/folders' ||
      joinedTempPath.startsWith('var/folders/') ||
      joinedTempPath === 'private/var/folders' ||
      joinedTempPath.startsWith('private/var/folders/')
    ) {
      return null;
    }
  }

  // Wpis chroniony pasuje tylko jako PREFIKS: `C:\Program Files\Onda` jest
  // odrzucane, natomiast `C:\Users\u\Music` i własny `Windows.old` użytkownika nie.
  for (let end = 0; end < segments.length; end++) {
    if (list.includes(segments.slice(0, end + 1).join(joiner))) return 'system';
  }
  return null;
}

/** Wygodna otoczka dla destrukcyjnych handlerów. */
export function isProtectedPath(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  return protectedPathReason(target, platform) !== null;
}

/**
 * True, gdy `target` leży w `root` lub jest mu równy. Separatory są normalizowane,
 * a na Windows porównanie ignoruje wielkość liter. Wymagane są dwie ścieżki
 * absolutne w tej samej gramatyce.
 */
export function isWithinRoot(
  target: unknown,
  root: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || typeof root !== 'string' || !target || !root) return false;
  if (!isAbsoluteFor(target, platform) || !isAbsoluteFor(root, platform)) return false;
  const normalized = normalizeFor(target, platform).replace(/[\\/]+$/, '');
  const normalizedRoot = normalizeFor(root, platform).replace(/[\\/]+$/, '');
  if (!normalizedRoot) return false;
  const separator = platform === 'win32' ? '\\' : '/';
  return normalized === normalizedRoot || normalized.startsWith(`${normalizedRoot}${separator}`);
}

/**
 * Ochrona korzeni biblioteki: inna niż destrukcyjna. `protectedPathReason`
 * blokuje wszystko bezpośrednio w korzeniu wolumenu, bo `C:\Users` obejmuje
 * wszystkie profile — ale legalnym rootem biblioteki bywa `D:\Muzyka`.
 * Tutaj blokujemy korzeń wolumenu, katalogi systemowe, kontenery profili
 * (`C:\Users`, `/home`) i sam profil; zwykłe foldery najwyższego poziomu
 * (`D:\Wideo`, `/Volumes/Media`) zostają dozwolone.
 */
export function isProtectedLibraryRoot(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || !target || target.includes('\0')) return true;
  if (!isAbsoluteFor(target, platform)) return true;
  if (isFilesystemRoot(target, platform)) return true;
  if (isUserProfileRoot(target, platform)) return true;
  const segments = segmentsOf(normalizeFor(target, platform), platform);
  if (segments.length === 0) return true;
  if (segments.length === 1) {
    const first = segments[0].toLowerCase();
    if (platform === 'win32') {
      return first === 'users' || WINDOWS_PROTECTED.some((entry) => entry.split('\\')[0] === first);
    }
    return (
      first === 'home' ||
      first === 'users' ||
      first === 'volumes' ||
      first === 'mnt' ||
      first === 'media' ||
      first === 'net' ||
      first === 'private' ||
      POSIX_PROTECTED.includes(first)
    );
  }
  return isProtectedPath(target, platform);
}

/**
 * Sam katalog domowy użytkownika (`C:\Users\<user>`, `/home/<user>`,
 * `/Users/<user>`), bez jego zawartości. `protectedPathReason` blokuje tylko
 * korzenie systemowe, więc mutacje fs muszą sprawdzić ten przypadek osobno.
 */
export function isUserProfileRoot(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || !target || target.includes('\0')) return false;
  if (!isAbsoluteFor(target, platform)) return false;
  const segments = segmentsOf(normalizeFor(target, platform), platform);
  if (segments.length !== 2) return false;
  const first = segments[0].toLowerCase();
  if (platform === 'win32') return first === 'users';
  return first === 'home' || first === 'users';
}

/**
 * Dodatkowa ochrona dla operacji destrukcyjnych: system + dom użytkownika +
 * jawnie podane korzenie profilu (`appData`, `userData`). Sprawdzamy tylko
 * dokładne ścieżki, nie całe poddrzewa — użytkownik musi móc zarządzać
 * własnymi plikami w domu.
 */
export function isProtectedDestructivePath(
  target: unknown,
  platform: NodeJS.Platform = process.platform,
  extraRoots: readonly string[] = []
): boolean {
  if (isProtectedPath(target, platform)) return true;
  if (isUserProfileRoot(target, platform)) return true;
  if (typeof target !== 'string' || !target) return false;
  const normalized = normalizeFor(target, platform).replace(/[\\/]+$/, '');
  return extraRoots.some((root) => {
    if (typeof root !== 'string' || !root) return false;
    const normalizedRoot = normalizeFor(root, platform).replace(/[\\/]+$/, '');
    return normalizedRoot.length > 0 && normalized === normalizedRoot;
  });
}

/**
 * Segmenty katalogów, których nie chcemy przyznawać serwerowi mediów nawet na
 * żądanie użytkownika (dane logowania, konfiguracja, profile przeglądarek).
 * To obrona w głąb wobec allowlisty rozszerzeń serwera: root i tak nie wyda
 * plików niebędących mediami, ale nie ma powodu utrwalać takich korzeni.
 */
const SENSITIVE_SEGMENTS = new Set([
  'appdata',
  '.ssh',
  '.aws',
  '.azure',
  '.gcloud',
  '.gnupg',
  '.kube',
  '.docker',
  '.config',
  '.local',
  '.cache',
  '.mozilla',
  '.thunderbird',
  'keychains',
  'login data',
  'cookies',
  '.netrc',
  '.npmrc',
  '.pypirc',
  '.git-credentials'
]);

/** True, gdy ścieżka leży w katalogu, któremu nie przyznajemy dostępu mediów. */
export function isSensitivePath(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || !target) return false;
  const segments = segmentsOf(normalizeFor(target, platform), platform);
  return segments.some((seg) => SENSITIVE_SEGMENTS.has(seg.toLowerCase()));
}

/**
 * Ścieżki uruchamiane przy logowaniu/restarcie systemu. Zapis tam jest
 * równoważny z trwałością kodu, więc downloader, `fs:copy`/`fs:move` i
 * `fs:mkdir` nie mogą ich używać jako celu — nawet gdy leżą w katalogu
 * użytkownika, którego nie blokuje `isProtectedDestructivePath`.
 */
const PERSISTENCE_SEGMENTS = new Set(['startup', 'launchagents', 'launchdaemons', 'autostart']);

export function isPersistencePath(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || !target) return false;
  const segments = segmentsOf(normalizeFor(target, platform), platform).map((seg) =>
    seg.toLowerCase()
  );
  return segments.some((seg) => PERSISTENCE_SEGMENTS.has(seg));
}

/**
 * True dla ścieżek w systemowym katalogu tymczasowym. `tmpdir()` na Windows
 * leży pod `AppData`, a na części systemów pod `.local` — bez tego wyjątku
 * legalne pliki tymczasowe (podglądy, narzędzia, testy) dostawały 403 z serwera
 * mediów mimo jawnego `media:grantAccess`.
 */
/**
 * True dla ścieżek w systemowym katalogu tymczasowym. `tmpdir()` na Windows
 * bywa krótką nazwą 8.3 (`RUNNER~1`), a `realpath` zwraca długą — porównujemy
 * oba warianty. Uwzględniamy też `TEMP`/`TMP`/`TMPDIR`/`RUNNER_TEMP`, bo CI
 * (szczególnie GitHub Actions) używa własnego katalogu tymczasowego.
 */
export function isSystemTempPath(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || !target) return false;
  const separator = platform === 'win32' ? '\\' : '/';
  const realOrSelf = (value: string): string => {
    try {
      return realpathSync.native(value);
    } catch {
      return value;
    }
  };
  // Kanonizacja korzeni (realpath) była liczona przy KAŻDYM żądaniu obrazu
  // `onda://`. Korzenie temp nie zmieniają się w czasie życia procesu, więc
  // cache jest kluczowany listą surowych wartości — testy, które podmieniają
  // TEMP/TMPDIR, nadal dostają świeży wynik.
  const roots = [
    tmpdir(),
    process.env.TEMP,
    process.env.TMP,
    process.env.TMPDIR,
    process.env.RUNNER_TEMP
  ].filter((value): value is string => typeof value === 'string' && value.length > 0);
  const cacheKey = `${platform}\0${roots.join('\0')}`;
  if (cacheKey !== tempVariantsKey) {
    const variants = new Set<string>();
    for (const root of roots) {
      for (const value of [root, realOrSelf(root)]) {
        variants.add(normalizeFor(value, platform).replace(/[\\/]+$/, ''));
      }
    }
    tempVariantsKey = cacheKey;
    tempVariants = [...variants];
  }
  for (const value of [target, realOrSelf(target)]) {
    const normalized = normalizeFor(value, platform);
    for (const root of tempVariants) {
      if (root && (normalized === root || normalized.startsWith(root + separator))) return true;
    }
  }
  return false;
}

let tempVariantsKey = '';
let tempVariants: string[] = [];

/**
 * Zewnętrzny root mediów (np. plik otwarty z argv przez `open-files`) może być
 * wrażliwym katalogiem tylko wtedy, gdy jest systemowym tempem. Same biblioteki
 * użytkownika nadal mogą leżeć w `.local`/`.config` — to ich świadoma decyzja.
 */
export function isAllowedExternalMediaRoot(
  target: unknown,
  platform: NodeJS.Platform = process.platform
): boolean {
  return isSystemTempPath(target, platform) || !isSensitivePath(target, platform);
}

/** Katalog nadrzędny ścieżki lub null, gdy ścieżka nie ma użytecznego rodzica. */
export function parentOf(target: string): string | null {
  const idx = Math.max(target.lastIndexOf('/'), target.lastIndexOf('\\'));
  if (idx <= 0) return null;
  return target.slice(0, idx);
}
