import type { WebContents } from 'electron';
import { chmod, copyFile, mkdir, rm } from 'fs/promises';
import { join } from 'path';
import { runCommand } from '../../utils/exec';
import { mainMessages } from '../../i18n-main';
import { getBinDir, invalidateBinaries } from '../../binaries';
import {
  ffmpegDownloadUrl,
  ffmpegSha256,
  ffmpegKind,
  ffmpegProbeUrl,
  ffmpegProbeSha256
} from './dependency-utils';
import {
  clearSignal,
  downloadFile,
  emitProgress,
  newSignal,
  verifyFileSha256,
  type InstallResult
} from './dependency-download';

// Instalacja zarzadzanego FFmpeg (archiwa Windows/Linux/macOS oraz natywne binarki).
// Re-eksport w dependency-install.ts zachowuje dotychczasowe importy.

// Wyodrębnia archiwum zip (Windows/macOS) lub tar.xz (Linux). macOS bsdtar i
// `unzip` obsługują zip; GNU tar w Linuxie nie, ale buildy dla Linuxa są w
// tar.xz, więc każda platforma trafia tylko na obsługiwany przez siebie ekstraktor.
async function extractArchive(archive: string, dest: string): Promise<void> {
  if (process.platform === 'win32') {
    // Escape'uje pojedyncze cudzysłowy dla dosłownych ścieżek w pojedynczych cudzysłowach PowerShell.
    const psLiteral = (p: string): string => p.replace(/'/g, "''");
    await runCommand(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${psLiteral(archive)}' -DestinationPath '${psLiteral(dest)}' -Force`
      ],
      { timeout: 300000 }
    ).catch(() => runCommand('tar', ['-xf', archive, '-C', dest], { timeout: 300000 }));
    return;
  }
  if (archive.endsWith('.tar.xz')) {
    await runCommand('tar', ['-xf', archive, '-C', dest], { timeout: 300000 });
    return;
  }
  await runCommand('unzip', ['-o', archive, '-d', dest], { timeout: 300000 }).catch(() =>
    runCommand('tar', ['-xf', archive, '-C', dest], { timeout: 300000 })
  );
}

// Kopiuje pobraną binarkę na miejsce i przywraca bit wykonywalności w POSIX.
async function installBinary(src: string, dest: string): Promise<void> {
  await copyFile(src, dest);
  if (process.platform !== 'win32') {
    await chmod(dest, 0o755);
  }
}

/**
 * Natywny, surowy plik wykonywalny (macOS ARM). Nie ma archiwum do rozpakowania:
 * pobieramy ffmpeg i ffprobe bezpośrednio, weryfikujemy SHA-256 i instalujemy.
 */
async function installFfmpegBinary(
  sender: WebContents,
  signal: AbortSignal,
  url: string,
  sha256: string,
  exe: string,
  cleanup: string[]
): Promise<InstallResult> {
  const binDir = getBinDir();
  await mkdir(binDir, { recursive: true });
  const ffmpegTmp = join(binDir, 'ffmpeg-download.bin');
  const ffprobeTmp = join(binDir, 'ffprobe-download.bin');
  const ffmpegDest = join(binDir, `ffmpeg${exe}`);
  const ffprobeDest = join(binDir, `ffprobe${exe}`);
  cleanup.push(ffmpegTmp, ffprobeTmp);

  const verify = async (file: string, expected: string): Promise<InstallResult | null> => {
    emitProgress(sender, 'ffmpeg', 'verify', 82);
    try {
      await verifyFileSha256(file, expected, signal);
      return null;
    } catch (e) {
      await rm(file, { force: true }).catch(() => {
        /* best-effort */
      });
      const err = e as { message?: string };
      if (err.message === 'cancelled' || signal.aborted) {
        return { success: false, cancelled: true };
      }
      return {
        success: false,
        error: 'Weryfikacja sumy kontrolnej nie powiodła się — pobrany plik jest uszkodzony.'
      };
    }
  };

  emitProgress(sender, 'ffmpeg', 'download', 5);
  await rm(ffmpegTmp, { force: true }).catch(() => {
    /* best-effort */
  });
  await downloadFile(url, ffmpegTmp, signal, (received, total) => {
    const pct = total > 0 ? 5 + Math.round((received / total) * 70) : 5;
    emitProgress(sender, 'ffmpeg', 'download', pct);
  });
  const ffmpegFailure = await verify(ffmpegTmp, sha256);
  if (ffmpegFailure) return ffmpegFailure;
  await installBinary(ffmpegTmp, ffmpegDest);

  const probeUrl = ffmpegProbeUrl();
  const probeSha256 = ffmpegProbeSha256();
  if (!probeUrl || !probeSha256) {
    return { success: false, error: 'Brak przypiętego ffprobe dla tej platformy.' };
  }
  emitProgress(sender, 'ffmpeg', 'download', 85);
  await rm(ffprobeTmp, { force: true }).catch(() => {
    /* best-effort */
  });
  await downloadFile(probeUrl, ffprobeTmp, signal, (received, total) => {
    const pct = total > 0 ? 85 + Math.round((received / total) * 12) : 85;
    emitProgress(sender, 'ffmpeg', 'download', pct);
  });
  const probeFailure = await verify(ffprobeTmp, probeSha256);
  if (probeFailure) return probeFailure;
  await installBinary(ffprobeTmp, ffprobeDest);

  invalidateBinaries();
  emitProgress(sender, 'ffmpeg', 'done', 100);
  return { success: true, path: ffmpegDest, managed: true };
}

// Pobiera przypięty zarządzany build FFmpeg do userData/bin i weryfikuje jego
// SHA-256. Archiwa Windows/Linux zawierają oba narzędzia; macOS dostarcza ffmpeg i
// ffprobe jako osobne archiwa (probe jest przypięty przez probeUrl/probeSha256).
export async function installFfmpegManaged(sender: WebContents): Promise<InstallResult> {
  const signal = newSignal('ffmpeg');
  const exe = process.platform === 'win32' ? '.exe' : '';
  const cleanup: string[] = [];
  try {
    const url = ffmpegDownloadUrl();
    const sha256 = ffmpegSha256();
    if (!url || !sha256) {
      return { success: false, error: 'Brak przypiętego FFmpeg dla tej platformy.' };
    }
    if (ffmpegKind() === 'binary') {
      return await installFfmpegBinary(sender, signal, url, sha256, exe, cleanup);
    }

    const binDir = getBinDir();
    await mkdir(binDir, { recursive: true });
    const archive = join(binDir, `ffmpeg-download${url.endsWith('.tar.xz') ? '.tar.xz' : '.zip'}`);
    const extractDir = join(binDir, 'ffmpeg-extract');
    const probeArchive = join(binDir, 'ffprobe-download.zip');
    const probeExtractDir = join(binDir, 'ffprobe-extract');
    const ffmpegDest = join(binDir, `ffmpeg${exe}`);
    const ffprobeDest = join(binDir, `ffprobe${exe}`);
    cleanup.push(archive, extractDir, probeArchive, probeExtractDir);

    emitProgress(sender, 'ffmpeg', 'download', 5);
    await rm(archive, { force: true }).catch(() => {
      /* best-effort */
    });
    await downloadFile(url, archive, signal, (received, total) => {
      const pct = total > 0 ? 5 + Math.round((received / total) * 75) : 5;
      emitProgress(sender, 'ffmpeg', 'download', pct);
    });

    emitProgress(sender, 'ffmpeg', 'verify', 82);
    try {
      await verifyFileSha256(archive, sha256, signal);
    } catch (e) {
      await rm(archive, { force: true }).catch(() => {
        /* best-effort */
      });
      const err = e as { message?: string };
      if (err.message === 'cancelled' || signal.aborted) {
        return { success: false, cancelled: true };
      }
      return {
        success: false,
        error: 'Weryfikacja sumy kontrolnej nie powiodła się — pobrany plik jest uszkodzony.'
      };
    }

    emitProgress(sender, 'ffmpeg', 'extract', 86);
    await rm(extractDir, { recursive: true, force: true }).catch(() => {
      /* best-effort */
    });
    await mkdir(extractDir, { recursive: true });
    await extractArchive(archive, extractDir);

    const { findFile } = await import('../zip-utils');
    const ffmpegFile = await findFile(extractDir, `ffmpeg${exe}`);
    if (!ffmpegFile) {
      return { success: false, error: `Nie znaleziono ffmpeg${exe} w pobranym archiwum.` };
    }
    await installBinary(ffmpegFile, ffmpegDest);

    // ffprobe: zwykle w tym samym archiwum; macOS publikuje go osobno.
    let probeFile = await findFile(extractDir, `ffprobe${exe}`);
    const probeUrl = ffmpegProbeUrl();
    const probeSha256 = ffmpegProbeSha256();
    if (!probeFile && probeUrl && probeSha256) {
      emitProgress(sender, 'ffmpeg', 'download', 92);
      await rm(probeArchive, { force: true }).catch(() => {
        /* best-effort */
      });
      await downloadFile(probeUrl, probeArchive, signal, () => {});
      await verifyFileSha256(probeArchive, probeSha256, signal);
      await rm(probeExtractDir, { recursive: true, force: true }).catch(() => {
        /* best-effort */
      });
      await mkdir(probeExtractDir, { recursive: true });
      await extractArchive(probeArchive, probeExtractDir);
      probeFile = await findFile(probeExtractDir, `ffprobe${exe}`);
    }
    if (!probeFile) {
      return { success: false, error: `Nie znaleziono ffprobe${exe} w pobranym archiwum.` };
    }
    await installBinary(probeFile, ffprobeDest);

    invalidateBinaries();
    emitProgress(sender, 'ffmpeg', 'done', 100);
    return { success: true, path: ffmpegDest, managed: true };
  } catch (e) {
    const err = e as { message?: string };
    if (err.message === 'cancelled' || signal.aborted) {
      return { success: false, cancelled: true };
    }
    return { success: false, error: err.message || mainMessages().depFfmpeg };
  } finally {
    for (const path of cleanup) {
      await rm(path, { recursive: true, force: true }).catch(() => {
        /* best-effort */
      });
    }
    clearSignal('ffmpeg');
  }
}
