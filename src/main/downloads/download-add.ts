import { randomUUID } from 'crypto';
import type { IpcDownloadJobInput, IpcDownloadTask } from '../../shared/types/ipc';
import { type Job, resolveOutputDir, isAllowedDownloadDir } from './download-helpers';
import { normalizeCoverSpec } from './cover-spec';
import { buildJobSource } from './download-source';
import { bindDownloadSourceAuth, loadSourceAuthIndex } from './source-auth';
import { resolveForCheck } from '../ipc/fs/fs-transfer';
import { resolveProvider } from '../../shared/provider';
import { isSafeAbsolutePath } from '../utils/validate';
import { isProtectedPath } from '../path-policy';
import { isProtectedAppDataPath } from '../utils/app-data';
import { privateNetworkAllowedForTarget } from '../ipc/network-target';
import { jobs, queueOrder, forgetJob, markQueueDirty } from './download-state';
import { pump } from './download-runner';
import { trustedPrivateNetworkOrigins } from './download-queue-restore';
import { snapshotDownloadTask } from './download-snapshot';

// Dodawanie zadan do kolejki pobran (z deduplikacja, walidacja katalogu docelowego,
// zaufaniem do sieci prywatnej i pokryciami). Mutacje kolejki sa w download-actions.ts.

/**
 * Usuwa id zadania z kolejki oczekujących.
 *
 * `indexOf` zwraca -1, gdy id nie jest w kolejce, a `splice(-1, 1)` usuwa
 * OSTATNI element — więc cancel/pause zadania spoza kolejki po cichu usuwał
 * niezwiązane pobieranie z kolejki.
 */
export function removeFromQueue(id: string): void {
  const idx = queueOrder.indexOf(id);
  if (idx >= 0) queueOrder.splice(idx, 1);
}

export async function addDownloadJobs(inputs: IpcDownloadJobInput[]): Promise<IpcDownloadTask[]> {
  const created: IpcDownloadTask[] = [];
  let replaced = 0;
  const trustedPrivateNetwork = await trustedPrivateNetworkOrigins();
  const sourceAuthIndex = await loadSourceAuthIndex();
  // Deduplikacja: po `videoId` (YouTube/SoundCloud) LUB po tożsamości providera
  // (`providerId:shareId:itemId`) — bez tego podwójne kliknięcie „Pobierz"/„Pobierz
  // wszystko" kolejkowało ten sam plik providera dwa razy. Zadania zakończone
  // błędem/anulowane NIE blokują nowej próby — są zastępowane poniżej.
  const dedupKeyOf = (input: IpcDownloadJobInput): string | null => {
    if (input.videoId) return `v:${input.videoId}`;
    const src = input.source;
    if (src?.mode === 'provider' && src.providerRef && src.providerItemId) {
      return `p:${src.providerRef.provider}:${src.providerRef.shareId}:${src.providerItemId}`;
    }
    return null;
  };
  const knownKeys = new Set<string>();
  for (const j of jobs.values()) {
    if (j.status === 'error' || j.status === 'cancelled') continue;
    const key = dedupKeyOf({ videoId: j.videoId, source: j.source } as IpcDownloadJobInput);
    if (key) knownKeys.add(key);
  }
  for (const input of inputs) {
    if (!input || !input.url) continue;
    const isHttpSource =
      input.source?.mode === 'http' ||
      input.source?.mode === 'soundcloud' ||
      input.source?.mode === 'provider';
    // Źródła generyczne (mega/cda/vk/drive) jawnie żądają yt-dlp — pomijamy
    // gate providera przeznaczony dla klasycznej ścieżki YouTube.
    const isExplicitYtdlp = input.source?.mode === 'ytdlp';
    if (!isHttpSource && !isExplicitYtdlp && !resolveProvider(input.url)) continue;
    const dedupKey = dedupKeyOf(input);
    if (dedupKey && knownKeys.has(dedupKey)) continue;
    if (dedupKey) {
      // Ponowne zakolejkowanie to retry poprzedniej próby: usuń każde zakończone błędem
      // lub anulowane zadanie o tym samym kluczu, aby kolejka trzymała jedno na element.
      for (const [id, j] of [...jobs.entries()]) {
        const jKey = dedupKeyOf({ videoId: j.videoId, source: j.source } as IpcDownloadJobInput);
        if (jKey !== dedupKey) continue;
        if (j.status !== 'error' && j.status !== 'cancelled') continue;
        removeFromQueue(id);
        forgetJob(id);
        jobs.delete(id);
        replaced++;
      }
      knownKeys.add(dedupKey);
    }
    // Pola wspólne dla każdego trybu źródła. Kiedyś były gubione, gdy obiekt source
    // był odbudowywany pole po polu: bez `sourceId`/`sourceItemId` ukończone pobieranie
    // ze źródła nigdy nie mogło zostać zapisane jako "downloaded", a bez
    // `allowPrivateNetwork` zaufanie do sieci prywatnej przyznane przez warstwę źródeł
    // było tracone przed uruchomieniem próby.
    const source = bindDownloadSourceAuth(buildJobSource(input.source), input.url, sourceAuthIndex);
    if (source) {
      // Zaufanie do sieci prywatnej wyłącznie gdy zapisane źródło o tym samym id
      // ma włączony dostęp, jego origin zgadza się z originem URL zadania, a
      // zapisany rekord jest jawną zgodą użytkownika (userApproved=true).
      const trustedOrigin =
        typeof source.sourceId === 'string'
          ? trustedPrivateNetwork.get(source.sourceId)
          : undefined;
      let allowPrivateNetwork = false;
      if (trustedOrigin) {
        try {
          allowPrivateNetwork = privateNetworkAllowedForTarget(input.url, trustedOrigin, true);
        } catch {
          // nieprawidłowy URL zadania — brak zaufania
        }
      }
      source.allowPrivateNetwork = allowPrivateNetwork;
    }
    const cover = normalizeCoverSpec(input.cover);
    // Pobierania z bezpośredniego URL nie mają kroku miniatury yt-dlp — odrzuć covery typu thumbnail.
    const finalCover = source && cover?.type === 'thumbnail' ? undefined : cover;
    const now = Date.now();
    const requestedOutputDir =
      typeof input.outputDir === 'string' &&
      isSafeAbsolutePath(input.outputDir) &&
      !isProtectedPath(input.outputDir) &&
      !isProtectedAppDataPath(input.outputDir)
        ? input.outputDir
        : '';
    // Sprawdzamy także wynik rozwinięcia `{channel}`/`{playlist}` — szablon
    // `C:\{channel}` z kanałem "Windows" daje katalog systemowy.
    const resolvedOutputDir = requestedOutputDir
      ? resolveOutputDir({
          outputDir: requestedOutputDir,
          channelTitle: input.channelTitle,
          playlistTitle: input.playlistTitle
        } as Job)
      : '';
    let safeOutputDir = '';
    if (
      requestedOutputDir &&
      isAllowedDownloadDir(requestedOutputDir) &&
      isAllowedDownloadDir(resolvedOutputDir)
    ) {
      // Symlink/junction w Pobranych może wskazywać na AppData/Startup; sprawdzamy
      // realne ścieżki, nie tylko leksykalne.
      const realRequested = await resolveForCheck(requestedOutputDir);
      const realResolved = await resolveForCheck(resolvedOutputDir);
      if (isAllowedDownloadDir(realRequested) && isAllowedDownloadDir(realResolved)) {
        safeOutputDir = requestedOutputDir;
      }
    }
    const job: Job = {
      id: randomUUID(),
      url: input.url,
      title: input.title || input.url,
      thumbnail: input.thumbnail,
      kind: input.kind === 'video' ? 'video' : 'audio',
      format: input.format || 'mp3',
      quality: input.quality || 'best',
      outputDir: safeOutputDir,
      filenameTemplate: input.filenameTemplate || '{title} - {artist}',
      progress: 0,
      speed: '',
      eta: '',
      status: 'pending',
      startedAt: now,
      videoId: input.videoId,
      channelId: input.channelId,
      channelTitle: input.channelTitle,
      playlistTitle: input.playlistTitle,
      cover: finalCover,
      coverStatus: 'none',
      metaOverride: input.metaOverride,
      subsLangs: input.subsLangs,
      subsFormat:
        input.subsFormat === 'vtt' || input.subsFormat === 'ass' ? input.subsFormat : 'srt',
      subsMode: input.subsMode === 'manual' || input.subsMode === 'auto' ? input.subsMode : 'best',
      subsFolder: !!input.subsFolder,
      subtitleStatus: 'none',
      audioQuality: input.audioQuality,
      audioLanguage: typeof input.audioLanguage === 'string' ? input.audioLanguage : undefined,
      videoContainer:
        input.videoContainer === 'mkv' || input.videoContainer === 'webm'
          ? input.videoContainer
          : 'mp4',
      sponsorBlock:
        input.sponsorBlock === 'mark' || input.sponsorBlock === 'remove'
          ? input.sponsorBlock
          : 'off',
      trimStart:
        typeof input.trimStart === 'number' && input.trimStart >= 0 ? input.trimStart : undefined,
      trimEnd: typeof input.trimEnd === 'number' && input.trimEnd > 0 ? input.trimEnd : undefined,
      addToLibrary: !!input.addToLibrary,
      source
    };
    jobs.set(job.id, job);
    if (job.status === 'pending') queueOrder.push(job.id);
    created.push(snapshotDownloadTask(job));
  }
  if (created.length || replaced) markQueueDirty();
  void pump();
  return created;
}
