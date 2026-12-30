import { readdir, stat, lstat, unlink, rm, copyFile, cp, rename, realpath } from 'fs/promises';
import { join, basename } from 'path';
import { stripDuplicateSuffix, fileHash, uniqueDestPath, getFileItem } from './fs-utils';
import { isSafeAbsolutePath, isSafeStringArray } from '../../utils/validate';
import {
  isProtectedDestructivePath,
  isPersistencePath,
  isSensitivePath,
  isSystemTempPath,
  parentOf
} from '../../path-policy';
import { isProtectedAppDataPath } from '../../utils/app-data';
import { mapLimit } from '../../utils/map-limit';
import { logger } from '../../../shared/logger';
import type { FsTransferChange } from '../../../shared/types/explorer';

// `fs:findDuplicates` hash'uje pliki-kandydatów. Przypadek użycia explorera to
// folder mediów, więc te limity są znacznie powyżej normalnej biblioteki i istnieją
// tylko po to, by jedno wywołanie nie wysyciło dysku.
const MAX_DUPLICATE_CANDIDATES = 5000;
const MAX_DUPLICATE_FILE_BYTES = 2 * 1024 * 1024 * 1024;
const DUPLICATE_HASH_CONCURRENCY = 4;
const SIMILAR_STAT_CONCURRENCY = 8;

export interface DupGroup {
  original: string;
  duplicates: string[];
}

// Wykrywanie duplikatów: grupuje pliki po nazwie z usuniętym sufiksem kopii i
// porównuje hashe w obrębie grupy. Ogranicza liczbę kandydatów i czytane bajty.
export async function findDuplicates(directory: string): Promise<DupGroup[]> {
  const groups: DupGroup[] = [];
  if (!isSafeAbsolutePath(directory)) {
    logger.warn('fs', 'findDuplicates rejected invalid path');
    return groups;
  }
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile())
      .slice(0, MAX_DUPLICATE_CANDIDATES)
      .map((e) => join(directory, e.name));

    const bucket = new Map<string, string[]>();
    for (const f of files) {
      const stripped = stripDuplicateSuffix(basename(f));
      if (stripped) {
        if (!bucket.has(stripped)) bucket.set(stripped, []);
        bucket.get(stripped)!.push(f);
      }
    }

    for (const [origName, candidates] of bucket) {
      const originalPath = join(directory, origName);
      let refPath = originalPath;
      let refStats: Awaited<ReturnType<typeof stat>> | null = null;
      try {
        refStats = await stat(originalPath);
      } catch {
        // brak oryginału — spodziewane, można wybrać kandydata jako referencję
      }
      if (!refStats?.isFile()) {
        if (candidates.length < 2) continue;
        refPath = candidates[0];
        try {
          refStats = await stat(refPath);
        } catch (e) {
          logger.warn('fs', `duplicate reference stat failed for ${refPath}`, e);
          continue;
        }
      }
      const refSize = refStats.size;
      if (refSize > MAX_DUPLICATE_FILE_BYTES) continue;
      let refHash: string | null = null;
      try {
        refHash = await fileHash(refPath, MAX_DUPLICATE_FILE_BYTES);
      } catch (e) {
        logger.warn('fs', `duplicate reference hash failed for ${refPath}`, e);
        continue;
      }
      if (!refHash) continue;
      const matches = await mapLimit(candidates, DUPLICATE_HASH_CONCURRENCY, async (c) => {
        if (c.toLowerCase() === refPath.toLowerCase()) return null;
        try {
          const s = await stat(c);
          if (s.size !== refSize) return null;
          return (await fileHash(c, MAX_DUPLICATE_FILE_BYTES)) === refHash ? c : null;
        } catch (e) {
          logger.warn('fs', `duplicate compare failed for ${c}`, e);
          return null;
        }
      });
      const dups = matches.filter((c): c is string => c !== null);
      if (dups.length > 0) groups.push({ original: refPath, duplicates: dups });
    }
  } catch (e) {
    logger.warn('fs', `findDuplicates failed for ${directory}`, e);
  }
  return groups;
}

// Podobne duplikaty: ten sam bazowy tytul (bez rozszerzenia i sufiksu kopii), ale
// inne pliki (format, jakosc, rozmiar). Najwiekszy plik jest proponowany jako oryginal.
export async function findSimilarDuplicates(directory: string): Promise<DupGroup[]> {
  const groups: DupGroup[] = [];
  if (!isSafeAbsolutePath(directory)) {
    logger.warn('fs', 'findSimilarDuplicates rejected invalid path');
    return groups;
  }
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile())
      .slice(0, MAX_DUPLICATE_CANDIDATES)
      .map((e) => join(directory, e.name));
    const bucket = new Map<string, string[]>();
    for (const file of files) {
      const name = basename(file);
      const stripped = stripDuplicateSuffix(name) ?? name;
      const dot = stripped.lastIndexOf('.');
      const base = (dot > 0 ? stripped.slice(0, dot) : stripped).trim().toLowerCase();
      if (!base) continue;
      if (!bucket.has(base)) bucket.set(base, []);
      bucket.get(base)!.push(file);
    }
    for (const candidates of bucket.values()) {
      if (candidates.length < 2) continue;
      const scaled = await mapLimit(candidates, SIMILAR_STAT_CONCURRENCY, async (path) => {
        try {
          const info = await stat(path);
          return info.isFile() ? { path, size: info.size } : null;
        } catch (e) {
          logger.warn('fs', `similar duplicate stat failed for ${path}`, e);
          return null;
        }
      });
      const sized = scaled.filter((item): item is { path: string; size: number } => item !== null);
      if (sized.length < 2) continue;
      sized.sort((a, b) => b.size - a.size || a.path.localeCompare(b.path));
      groups.push({ original: sized[0].path, duplicates: sized.slice(1).map((item) => item.path) });
    }
  } catch (e) {
    logger.warn('fs', `findSimilarDuplicates failed for ${directory}`, e);
  }
  return groups;
}

/**
 * Ścieżka do sprawdzenia po rozwiązaniu symlinków. Dla nieistniejącego celu
 * rozwiązujemy rodzica i dokładamy nazwę, żeby kopiowanie do nowego folderu
 * nadal działało.
 */
export async function resolveForCheck(target: string): Promise<string> {
  try {
    return await realpath(target);
  } catch {
    const parent = parentOf(target);
    if (!parent) return target;
    try {
      return join(await realpath(parent), basename(target));
    } catch {
      return target;
    }
  }
}

/**
 * Wspólna walidacja `fs:move`/`fs:copy`: argumenty, chroniony cel i (dla
 * przenoszenia, które usuwa źródło) chronione źródła. Zwraca `null`, gdy cała
 * operacja jest odrzucona, oraz przefiltrowaną listę źródeł.
 */
export async function validateTransferArgs(
  paths: unknown,
  destination: unknown,
  op: 'move' | 'copy',
  extraRoots: readonly string[] = []
): Promise<{ sources: string[]; destination: string } | null> {
  if (!isSafeStringArray(paths) || !isSafeAbsolutePath(destination)) {
    logger.warn('fs', `${op} rejected invalid arguments`);
    return null;
  }
  const realDestination = await resolveForCheck(destination);
  // Oba warianty (podany i realny) muszą przejść politykę: `realpath` łapie
  // symlink/junction do katalogu systemowego lub `userData`, a jawne blokady
  // AppData/sensitive/persistence nie pozwalają na zapis do Startup/autostart.
  if (
    [destination, realDestination].some(
      (target) =>
        isProtectedDestructivePath(target, process.platform, extraRoots) ||
        isProtectedAppDataPath(target) ||
        (isSensitivePath(target) && !isSystemTempPath(target)) ||
        isPersistencePath(target)
    )
  ) {
    logger.warn('fs', `${op} rejected protected destination: ${destination}`);
    return null;
  }
  const sources: string[] = [];
  for (const src of paths) {
    if (!isSafeAbsolutePath(src)) continue;
    const realSource = await resolveForCheck(src);
    // Kopiowanie nie usuwa źródła, ale nadal nie może być kanałem odczytu
    // sekretów/systemu: `fs:copy ~/.ssh/id_rsa` + rename + readTextFile było
    // pełnym obejściem polityki odczytu. Ten sam guard obowiązuje copy i move.
    if (
      [src, realSource].some(
        (target) =>
          isProtectedDestructivePath(target, process.platform, extraRoots) ||
          isProtectedAppDataPath(target) ||
          (isSensitivePath(target) && !isSystemTempPath(target)) ||
          isPersistencePath(target)
      )
    ) {
      logger.warn('fs', `${op} rejected protected source: ${src}`);
      continue;
    }
    sources.push(src);
  }
  return { sources, destination };
}

async function describeTransfer(from: string, to: string): Promise<FsTransferChange | null> {
  try {
    const stats = await stat(to);
    return { from, to, item: getFileItem(to, stats, basename(to)) };
  } catch (e) {
    logger.warn('fs', `transfer metadata failed for ${to}`, e);
    return null;
  }
}

/** Przenosi pliki/katalogi (rename z fallbackiem copy+delete) do `destination`. */
export async function moveItems(
  paths: unknown,
  destination: unknown,
  extraRoots: readonly string[] = []
): Promise<FsTransferChange[]> {
  const args = await validateTransferArgs(paths, destination, 'move', extraRoots);
  const changes: FsTransferChange[] = [];
  if (!args) return changes;
  for (const src of args.sources) {
    try {
      const name = basename(src);
      const dest = await uniqueDestPath(join(args.destination, name));
      if (src.toLowerCase() === dest.toLowerCase()) continue;
      await rename(src, dest);
      const change = await describeTransfer(src, dest);
      if (change) changes.push(change);
    } catch {
      try {
        const name = basename(src);
        const dest = await uniqueDestPath(join(args.destination, name));
        const s = await lstat(src);
        if (s.isDirectory()) {
          await cp(src, dest, { recursive: true });
          await rm(src, { recursive: true, force: true });
        } else {
          await copyFile(src, dest);
          await unlink(src);
        }
        const change = await describeTransfer(src, dest);
        if (change) changes.push(change);
      } catch (err2) {
        logger.error('fs', `fs:move failed for ${src}`, err2);
      }
    }
  }
  return changes;
}

/** Kopiuje pliki/katalogi do `destination`. */
export async function copyItems(
  paths: unknown,
  destination: unknown,
  extraRoots: readonly string[] = []
): Promise<FsTransferChange[]> {
  const args = await validateTransferArgs(paths, destination, 'copy', extraRoots);
  const changes: FsTransferChange[] = [];
  if (!args) return changes;
  for (const src of args.sources) {
    try {
      const name = basename(src);
      const dest = await uniqueDestPath(join(args.destination, name));
      const s = await lstat(src);
      if (s.isDirectory()) {
        await cp(src, dest, { recursive: true });
      } else {
        await copyFile(src, dest);
      }
      const change = await describeTransfer(src, dest);
      if (change) changes.push(change);
    } catch (err) {
      logger.error('fs', `fs:copy failed for ${src}`, err);
    }
  }
  return changes;
}
