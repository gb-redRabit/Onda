import { describe, it, expect } from 'vitest';
import { isSafeAbsolutePath, isSafeStringArray } from '../validate';

describe('isSafeAbsolutePath', () => {
  it('accepts a valid absolute path', () => {
    expect(isSafeAbsolutePath('C:/Users/test/file.mp3')).toBe(true);
    expect(isSafeAbsolutePath('/home/user/file.mp3')).toBe(true);
  });

  it('rejects non-strings, empty strings and relative paths', () => {
    expect(isSafeAbsolutePath(null)).toBe(false);
    expect(isSafeAbsolutePath(undefined)).toBe(false);
    expect(isSafeAbsolutePath(123)).toBe(false);
    expect(isSafeAbsolutePath('')).toBe(false);
    expect(isSafeAbsolutePath('relative/file.mp3')).toBe(false);
  });

  it('rejects null bytes, CR/LF and oversized paths', () => {
    expect(isSafeAbsolutePath('C:/a\0b.mp3')).toBe(false);
    expect(isSafeAbsolutePath('/tmp/a\nb.mp3')).toBe(false);
    expect(isSafeAbsolutePath('/tmp/a\rb.mp3')).toBe(false);
    expect(isSafeAbsolutePath('C:/' + 'a'.repeat(5000))).toBe(false);
  });

  it('rejects Windows device namespaces and NTFS alternate data streams', () => {
    expect(isSafeAbsolutePath('\\\\?\\C:\\Users\\me\\AppData\\Onda\\bin\\yt-dlp.exe')).toBe(false);
    expect(isSafeAbsolutePath('\\\\.\\pipe\\onda')).toBe(false);
    expect(isSafeAbsolutePath('C:\\Users\\me\\file.exe:stream')).toBe(false);
    expect(isSafeAbsolutePath('C:\\Users\\me\\file.mp3')).toBe(true);
    // Dwukropek jest legalny w nazwie na POSIX; na Windows ta sama ścieżka jest
    // drive-relative i dwukropek oznacza strumień NTFS.
    if (process.platform === 'win32') {
      expect(isSafeAbsolutePath('/tmp/song:live.mp3')).toBe(false);
    } else {
      expect(isSafeAbsolutePath('/tmp/song:live.mp3')).toBe(true);
    }
  });
});

describe('isSafeStringArray', () => {
  it('accepts an array of strings', () => {
    expect(isSafeStringArray(['a', 'b'])).toBe(true);
    expect(isSafeStringArray([])).toBe(true);
  });

  it('rejects non-arrays and mixed arrays', () => {
    expect(isSafeStringArray('a')).toBe(false);
    expect(isSafeStringArray([1, 2])).toBe(false);
    expect(isSafeStringArray(['a', null])).toBe(false);
  });

  it('rejects oversized arrays', () => {
    expect(isSafeStringArray(Array.from({ length: 10_001 }, () => 'a'))).toBe(false);
  });
});
