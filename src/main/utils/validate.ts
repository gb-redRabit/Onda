import { isAbsolute, win32 as win32Path } from 'path';

const MAX_PATH_LENGTH = 4096;
const MAX_STRING_ARRAY_ITEMS = 10_000;

// `\\?\C:\...` i `\\.\pipe\...` omijają normalizację i leksykalne porównania
// ścieżek w politykach (`isWithinRoot`, `isProtectedAppDataPath`). Renderer nigdy
// nie potrzebuje tej gramatyki — każda ścieżka z nią jest odrzucana.
const WINDOWS_DEVICE_PREFIX = /^[\\/]{2}[?.][\\/]/;
const WINDOWS_DRIVE_PREFIX = /^[A-Za-z]:/;

/**
 * NTFS Alternate Data Stream (`plik.exe:stream`) nie jest osobnym plikiem dla
 * `extname()`, więc potrafi ominąć allowlisty rozszerzeń. Odrzucamy `:` poza
 * pozycją litery dysku, ale tylko dla ścieżek w gramatyce Windows — na POSIX
 * dwukropek jest legalnym znakiem nazwy.
 */
function hasNtfsAlternateDataStream(value: string): boolean {
  const isWindowsPath = WINDOWS_DRIVE_PREFIX.test(value) || value.startsWith('\\\\');
  // Na Windows każda ścieżka używa przestrzeni Win32 — także `/tmp/a:b`
  // (drive-relative), gdzie dwukropek jest strumieniem NTFS. Na innych hostach
  // sprawdzamy tylko jawną gramatykę Windows, żeby nie odrzucać legalnych
  // nazw POSIX z dwukropkiem.
  if (process.platform !== 'win32' && !isWindowsPath) return false;
  const rest = WINDOWS_DRIVE_PREFIX.test(value) ? value.slice(2) : value;
  return rest.includes(':');
}

// Argumenty IPC pochodzą z renderera i nigdy nie są zaufane. Te strażniki
// walidują kształt argumentów systemu plików, zanim uruchomi się jakakolwiek operacja fs.

export function isSafeAbsolutePath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!value || value.length > MAX_PATH_LENGTH) return false;
  if (value.includes('\0')) return false;
  // CR/LF są legalne w nazwach na POSIX, ale trafiają do list argumentów i plików
  // (`ffconcat`: `file '…'`), więc mogłyby wstrzyknąć dodatkowe dyrektywy.
  if (value.includes('\r') || value.includes('\n')) return false;
  if (WINDOWS_DEVICE_PREFIX.test(value)) return false;
  if (hasNtfsAlternateDataStream(value)) return false;
  // Akceptuj ścieżkę absolutną w którejkolwiek gramatyce — win32 (C:/... lub C:\...)
  // albo posix (/...). Wywołujący IPC są testowani na wszystkich platformach, a
  // ścieżka jest "safe-absolute" tylko wtedy, gdy jest jednoznacznie absolutna w co
  // najmniej jednej gramatyce.
  return isAbsolute(value) || win32Path.isAbsolute(value);
}

export function isSafeStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_STRING_ARRAY_ITEMS &&
    value.every((v) => typeof v === 'string' && v.length <= MAX_PATH_LENGTH)
  );
}
