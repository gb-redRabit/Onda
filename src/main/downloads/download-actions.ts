import { logger } from '../../shared/logger';
import type { IpcDownloadJobInput, IpcDownloadTask } from '../../shared/types/ipc';
import { snapshotDownloadTask } from './download-snapshot';
import { resolveProvider } from '../../shared/provider';
import {
  jobs,
  queueOrder,
  jobAbortControllers,
  collectPersistableJobs,
  forgetJob,
  markQueueDirty,
  persist
} from './download-state';
import { pump } from './download-runner';
import { runCoverStep } from './download-post-process';
import { killDownloadProcess } from './kill-download-process';
import { restoreDownloadQueue } from './download-queue-restore';

// Mutacje kolejki (add/cancel/pause/resume/move/list/import/export/clear),
// wyodrębnione z `download-manager.ts` (plan 2.8). Przywracanie kolejki i
// zaufanie do sieci prywatnej żyją w `download-queue-restore.ts`.
export { restoreDownloadQueue };

import { addDownloadJobs, removeFromQueue } from './download-add';
export { addDownloadJobs };

export function cancelDownloadJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job) return false;
  if (job.status === 'pending') {
    removeFromQueue(id);
    job.status = 'cancelled';
    persist(job);
    return true;
  }
  if (job.status === 'paused') {
    job.status = 'cancelled';
    persist(job);
    return true;
  }
  if (job.status === 'downloading' && job.child) {
    job.status = 'cancelled';
    persist(job);
    killDownloadProcess(job.child);
    return true;
  }
  // Zadania w trybie HTTP nie mają procesu potomnego — anuluj przez AbortController.
  if (job.status === 'downloading' && !job.child) {
    const ac = jobAbortControllers.get(id);
    if (ac) {
      job.status = 'cancelled';
      persist(job);
      ac.abort();
      return true;
    }
  }
  return false;
}

export function pauseDownloadJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job) return false;
  if (job.status === 'pending') {
    removeFromQueue(id);
    job.status = 'paused';
    persist(job);
    return true;
  }
  if (job.status === 'downloading' && job.child) {
    job.status = 'paused';
    persist(job);
    try {
      killDownloadProcess(job.child);
    } catch {
      /* już nie istnieje */
    }
    return true;
  }
  // Zadania w trybie HTTP — anuluj strumień przez AbortController.
  if (job.status === 'downloading' && !job.child) {
    const ac = jobAbortControllers.get(id);
    if (ac) {
      job.status = 'paused';
      persist(job);
      ac.abort();
      return true;
    }
  }
  return false;
}

export function resumeDownloadJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job || job.status !== 'paused') return false;
  job.status = 'pending';
  job.error = undefined;
  persist(job);
  queueOrder.push(id);
  void pump();
  return true;
}

// Ponownie uruchamia krok okładki dla już ukończonego zadania, bez ponownego
// pobierania pliku. Obsługuje okładki custom/frame/clip (miniaturę osadza yt-dlp
// w trakcie pobierania, więc nie da się jej ponowić osobno).
export async function retryCoverProcessing(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const job = jobs.get(id);
  if (!job) return { success: false, error: 'task not found' };
  if (job.status !== 'completed' || !job.outputPath) {
    return { success: false, error: 'task not completed' };
  }
  const cover = job.cover;
  if (!cover || cover.type === 'none' || cover.type === 'thumbnail') {
    return { success: false, error: 'cover cannot be retried' };
  }
  // Stan `fetching` jest emitowany przez `runCoverStep` → `persist`, więc UI
  // pokazuje spinner bez osobnego broadcastu.
  job.coverError = undefined;
  await runCoverStep(job);
  return job.coverStatus === 'error'
    ? { success: false, error: job.coverError }
    : { success: true };
}

// Wstrzymuje całą kolejkę: zadania oczekujące opuszczają kolejkę, aktywne pobrania są
// zabijane (ich pliki `.part` są później wznawiane przez `--continue`).
export function pauseAllDownloads(): boolean {
  let changed = false;
  queueOrder.length = 0;
  for (const job of jobs.values()) {
    if (job.status === 'pending') {
      job.status = 'paused';
      persist(job);
      changed = true;
    } else if (job.status === 'downloading') {
      job.status = 'paused';
      persist(job);
      if (job.child) {
        killDownloadProcess(job.child);
      } else {
        // Zadania HTTP/direct-URL nie mają procesu potomnego — bez abortu strumień
        // leciał dalej i „wznów wszystkie" startowało drugi zapis do tego samego .part.
        jobAbortControllers.get(job.id)?.abort();
      }
      changed = true;
    }
  }
  return changed;
}

// Wznawia każde wstrzymane zadanie i ponownie pompuje kolejkę.
export function resumeAllDownloads(): boolean {
  let changed = false;
  for (const job of jobs.values()) {
    if (job.status === 'paused') {
      job.status = 'pending';
      job.error = undefined;
      persist(job);
      queueOrder.push(job.id);
      changed = true;
    }
  }
  if (changed) void pump();
  return changed;
}

// Przenosi oczekujące zadanie na początek kolejki ("download now").
export function moveDownloadToFront(id: string): boolean {
  const job = jobs.get(id);
  if (!job || job.status !== 'pending') return false;
  const idx = queueOrder.indexOf(id);
  if (idx >= 0) queueOrder.splice(idx, 1);
  queueOrder.unshift(id);
  markQueueDirty();
  void pump();
  return true;
}

// Zamienia oczekujące zadanie z sąsiadem w kolejce (direction -1 = w górę, 1 = w dół).
export function moveDownload(id: string, direction: -1 | 1): boolean {
  const job = jobs.get(id);
  if (!job || job.status !== 'pending') return false;
  const idx = queueOrder.indexOf(id);
  if (idx < 0) return false;
  const target = idx + direction;
  if (target < 0 || target >= queueOrder.length) return false;
  [queueOrder[idx], queueOrder[target]] = [queueOrder[target], queueOrder[idx]];
  markQueueDirty();
  return true;
}

export function listDownloadJobs(): IpcDownloadTask[] {
  return [...jobs.values()].map(snapshotDownloadTask);
}

// Tworzy snapshoty zadań nadających się do zapisu (pending/paused/downloading/error) na potrzeby eksportu.
export function exportQueue(): IpcDownloadTask[] {
  return collectPersistableJobs();
}

// Ponownie kolejkuje listę wcześniej zapisanych zadań (import). Zadania w stanie
// końcowym są odrzucane; aktywne są dodawane ponownie jako praca oczekująca.
export async function importQueue(tasks: IpcDownloadTask[]): Promise<number> {
  const inputs: IpcDownloadJobInput[] = [];
  for (const t of tasks) {
    if (!t || typeof t.url !== 'string') continue;
    const isHttpSource =
      t.source?.mode === 'http' || t.source?.mode === 'soundcloud' || t.source?.mode === 'provider';
    const isExplicitYtdlp = t.source?.mode === 'ytdlp';
    if (!isHttpSource && !isExplicitYtdlp && !resolveProvider(t.url)) continue;
    if (t.status === 'completed' || t.status === 'cancelled') continue;
    inputs.push({
      url: t.url,
      title: t.title,
      thumbnail: t.thumbnail,
      kind: t.kind,
      format: t.format,
      quality: t.quality,
      outputDir: t.outputDir,
      filenameTemplate: t.filenameTemplate,
      videoId: t.videoId,
      channelId: t.channelId,
      channelTitle: t.channelTitle,
      playlistTitle: t.playlistTitle,
      cover: t.cover,
      metaOverride: t.metaOverride,
      subsLangs: t.subsLangs,
      subsFormat: t.subsFormat,
      subsMode: t.subsMode,
      subsFolder: t.subsFolder,
      audioQuality: t.audioQuality,
      audioLanguage: t.audioLanguage,
      videoContainer: t.videoContainer,
      sponsorBlock: t.sponsorBlock,
      trimStart: t.trimStart,
      trimEnd: t.trimEnd,
      source: t.source
    });
  }
  const created = await addDownloadJobs(inputs);
  return created.length;
}

export function clearFinishedDownloads(): boolean {
  let removed = false;
  for (const [id, job] of [...jobs.entries()]) {
    if (job.status === 'completed' || job.status === 'error' || job.status === 'cancelled') {
      // Usuwa też memo statusu i ewentualny abort controller, inaczej obie
      // mapy rosną przez cały czas trwania sesji.
      forgetJob(id);
      removeFromQueue(id);
      jobs.delete(id);
      removed = true;
    }
  }
  if (removed) {
    logger.info('downloads', 'cleared finished jobs');
    markQueueDirty();
  }
  return removed;
}
