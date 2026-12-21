import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { usePlayerStore } from '../player';
import { useSettingsStore } from '../settings';
import { useLibraryStore } from '../library';
import type { MediaFile } from '@renderer/types/media';
import { logger } from '@shared/logger';
import { setPlayerVideoElement } from '@renderer/utils/playerVideoElement';

const core = vi.hoisted(() => ({
  enabled: false,
  send: vi.fn()
}));

vi.mock('@renderer/utils/runtimeMode', () => ({
  isCoreShell: () => core.enabled,
  setCoreShellMode: vi.fn()
}));
vi.mock('@renderer/core/coreClient', () => ({
  sendCoreCommand: core.send,
  coreState: { value: null },
  initCoreClient: vi.fn()
}));

function makeTrack(id: string): MediaFile {
  return {
    id,
    name: `Track ${id}`,
    path: `/music/${id}.mp3`,
    extension: '.mp3',
    mimeType: 'audio/mpeg',
    size: 1000,
    addedAt: Date.now(),
    playCount: 0,
    type: 'audio'
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  core.enabled = false;
  core.send.mockClear();
});

describe('setTrack', () => {
  it('sets the current track and starts playing', () => {
    const store = usePlayerStore();
    const t = makeTrack('1');
    store.setTrack(t);
    expect(store.currentTrack?.id).toBe('1');
    expect(store.currentTime).toBe(0);
    expect(store.isPlaying).toBe(true);
  });

  it('pushes previous track to history', () => {
    const store = usePlayerStore();
    const t1 = makeTrack('1');
    const t2 = makeTrack('2');
    store.setTrack(t1);
    store.setTrack(t2);
    expect(store.history.map((h) => h.id)).toContain('1');
    expect(store.currentTrack?.id).toBe('2');
  });

  it('limits history to 100 entries', () => {
    const store = usePlayerStore();
    for (let i = 0; i < 101; i++) {
      store.setTrack(makeTrack(String(i)));
    }
    expect(store.history.length).toBeLessThanOrEqual(100);
  });

  it('does not request a resume by default', () => {
    const store = usePlayerStore();
    const t = makeTrack('1');
    store.setTrack(t);
    expect(store.consumeResumeIntent(t.path)).toBe(false);
  });

  it('requests a resume once when setTrack is told to', () => {
    const store = usePlayerStore();
    const t = makeTrack('1');
    store.setTrack(t, { resume: true });
    expect(store.consumeResumeIntent(t.path)).toBe(true);
    // Jednorazowe: następny konsument nie może tego zobaczyć.
    expect(store.consumeResumeIntent(t.path)).toBe(false);
  });

  it('never leaks a resume intent onto another track', () => {
    const store = usePlayerStore();
    const t1 = makeTrack('1');
    const t2 = makeTrack('2');
    store.setTrack(t1, { resume: true });
    expect(store.consumeResumeIntent(t2.path)).toBe(false);
    expect(store.consumeResumeIntent(t1.path)).toBe(true);
  });

  it('clears a pending online stream when the user selects a local track', () => {
    const store = usePlayerStore();
    store.streamPending = makeTrack('stream');
    store.setTrack(makeTrack('local'));
    expect(store.streamPending).toBeNull();
  });

  it('clears a pending online stream when the track is cleared', () => {
    const store = usePlayerStore();
    store.streamPending = makeTrack('stream');
    store.clearTrack();
    expect(store.streamPending).toBeNull();
  });
});

describe('play/pause/toggle', () => {
  it('play sets isPlaying true', () => {
    const store = usePlayerStore();
    store.isPlaying = false;
    store.play();
    expect(store.isPlaying).toBe(true);
  });

  it('pause sets isPlaying false', () => {
    const store = usePlayerStore();
    store.isPlaying = true;
    store.pause();
    expect(store.isPlaying).toBe(false);
  });

  it('togglePlay flips isPlaying', () => {
    const store = usePlayerStore();
    store.isPlaying = false;
    store.togglePlay();
    expect(store.isPlaying).toBe(true);
    store.togglePlay();
    expect(store.isPlaying).toBe(false);
  });
});

describe('seek / volume / mute', () => {
  it('seek sets currentTime', () => {
    const store = usePlayerStore();
    store.seek(42);
    expect(store.currentTime).toBe(42);
  });

  it('setVolume clamps between 0 and 1', () => {
    const store = usePlayerStore();
    store.setVolume(1.5);
    expect(store.volume).toBe(1);
    store.setVolume(-1);
    expect(store.volume).toBe(0);
    store.setVolume(0.5);
    expect(store.volume).toBe(0.5);
  });

  it('toggleMute flips isMuted', () => {
    const store = usePlayerStore();
    store.isMuted = false;
    store.toggleMute();
    expect(store.isMuted).toBe(true);
    store.toggleMute();
    expect(store.isMuted).toBe(false);
  });
});

describe('shuffle', () => {
  it('toggleShuffle flips shuffle', () => {
    const store = usePlayerStore();
    expect(store.shuffle).toBe(false);
    store.toggleShuffle();
    expect(store.shuffle).toBe(true);
    store.toggleShuffle();
    expect(store.shuffle).toBe(false);
  });
});

describe('repeat', () => {
  it('cycleRepeat cycles none -> all -> one -> none', () => {
    const store = usePlayerStore();
    expect(store.repeat).toBe('none');
    store.cycleRepeat();
    expect(store.repeat).toBe('all');
    store.cycleRepeat();
    expect(store.repeat).toBe('one');
    store.cycleRepeat();
    expect(store.repeat).toBe('none');
  });
});

describe('queue management', () => {
  it('addToQueue adds a track', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('1'));
    expect(store.queue).toHaveLength(1);
    expect(store.queue[0]!.id).toBe('1');
  });

  it('addToQueueMultiple adds multiple tracks', () => {
    const store = usePlayerStore();
    store.addToQueueMultiple([makeTrack('1'), makeTrack('2')]);
    expect(store.queue).toHaveLength(2);
  });

  it('playNext puts the track at the front of pendingQueue', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('after'));
    store.playNext(makeTrack('next'));
    expect(store.pendingQueue.map((t) => t.id)).toEqual(['next']);
    expect(store.displayQueue.map((t) => t.id)).toEqual(['next', 'after']);
  });

  it('setTrack removes the same path from both upcoming queues', () => {
    const store = usePlayerStore();
    const item = makeTrack('same');
    store.pendingQueue.push({ ...item });
    store.addToQueue({ ...item });
    store.addToQueue(makeTrack('other'));

    store.setTrack(item);

    expect(store.currentTrack?.id).toBe('same');
    expect(store.pendingQueue).toHaveLength(0);
    expect(store.queue.map((t) => t.id)).toEqual(['other']);
  });

  it('removeFromQueue removes by index', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('1'));
    store.addToQueue(makeTrack('2'));
    store.removeFromQueue(0);
    expect(store.queue).toHaveLength(1);
    expect(store.queue[0]!.id).toBe('2');
  });

  it('clearQueue empties queue and pendingQueue', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('1'));
    store.pendingQueue.push(makeTrack('p1'));
    store.clearQueue();
    expect(store.queue).toHaveLength(0);
    expect(store.pendingQueue).toHaveLength(0);
  });

  it('enrichPendingQueue enriches pending items (does not move them)', () => {
    const store = usePlayerStore();
    const p = makeTrack('p1');
    store.pendingQueue.push(p);
    store.enrichPendingQueue();
    expect(store.pendingQueue).toHaveLength(1);
  });

  it('queueLength counts both queue and pendingQueue', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('1'));
    store.pendingQueue.push(makeTrack('p1'));
    expect(store.queueLength).toBe(2);
  });

  it('displayQueue shows pending first then queue', () => {
    const store = usePlayerStore();
    const p1 = makeTrack('p1');
    const q1 = makeTrack('q1');
    store.pendingQueue.push(p1);
    store.addToQueue(q1);
    expect(store.displayQueue.map((t) => t.id)).toEqual(['p1', 'q1']);
  });

  it('insertInQueue inserts at index', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('1'));
    store.addToQueue(makeTrack('3'));
    store.insertInQueue(1, makeTrack('2'));
    expect(store.queue.map((t) => t.id)).toEqual(['1', '2', '3']);
  });

  it('reorderQueue moves item from source to target', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('1'));
    store.addToQueue(makeTrack('2'));
    store.addToQueue(makeTrack('3'));
    store.reorderQueue(0, 2);
    expect(store.queue.map((t) => t.id)).toEqual(['2', '3', '1']);
  });

  it('reorderQueue moves one step down and up', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('1'));
    store.addToQueue(makeTrack('2'));
    store.reorderQueue(0, 1);
    expect(store.queue.map((t) => t.id)).toEqual(['2', '1']);
    store.reorderQueue(1, 0);
    expect(store.queue.map((t) => t.id)).toEqual(['1', '2']);
  });

  it('reorderQueue keeps pending moves inside pending', () => {
    const store = usePlayerStore();
    store.pendingQueue.push(makeTrack('p1'), makeTrack('p2'));
    store.reorderQueue(0, 1);
    expect(store.pendingQueue.map((t) => t.id)).toEqual(['p2', 'p1']);
    expect(store.queue).toEqual([]);
  });

  it('removeFromQueue handles pendingQueue items', () => {
    const store = usePlayerStore();
    store.pendingQueue.push(makeTrack('p1'));
    store.addToQueue(makeTrack('q1'));
    store.removeFromQueue(0);
    expect(store.pendingQueue).toHaveLength(0);
    expect(store.queue).toHaveLength(1);
  });

  it('toggleQueue flips queueVisible', () => {
    const store = usePlayerStore();
    store.toggleQueue();
    expect(store.queueVisible).toBe(true);
    store.toggleQueue();
    expect(store.queueVisible).toBe(false);
  });

  it('toggleSubtitlePanel flips subtitlePanelVisible', () => {
    const store = usePlayerStore();
    store.toggleSubtitlePanel();
    expect(store.subtitlePanelVisible).toBe(true);
    store.toggleSubtitlePanel();
    expect(store.subtitlePanelVisible).toBe(false);
  });
});

describe('nextTrack', () => {
  it('returns null when queue is empty and no history', () => {
    const store = usePlayerStore();
    expect(store.nextTrack()).toBeNull();
  });

  it('takes from pendingQueue first', () => {
    const store = usePlayerStore();
    const p1 = makeTrack('p1');
    store.pendingQueue.push(p1);
    const next = store.nextTrack();
    expect(next?.id).toBe('p1');
    expect(store.pendingQueue).toHaveLength(0);
  });

  it('takes from queue when pendingQueue is empty', () => {
    const store = usePlayerStore();
    store.addToQueue(makeTrack('q1'));
    const next = store.nextTrack();
    expect(next?.id).toBe('q1');
    expect(store.queue).toHaveLength(0);
  });

  it('returns current track if repeat one', () => {
    const store = usePlayerStore();
    const t = makeTrack('1');
    store.setTrack(t);
    store.repeat = 'one';
    store.currentTime = 10;
    const next = store.nextTrack();
    expect(next?.id).toBe('1');
    expect(store.currentTime).toBe(0);
  });

  it('repeats from history when repeat all and queue empty', () => {
    const store = usePlayerStore();
    const t1 = makeTrack('1');
    const t2 = makeTrack('2');
    store.setTrack(t1);
    store.setTrack(t2);
    store.repeat = 'all';
    const next = store.nextTrack();
    expect(next?.id).toBe('1');
  });
});

describe('prevTrack', () => {
  it('returns null when history is empty', () => {
    const store = usePlayerStore();
    expect(store.prevTrack()).toBeNull();
  });

  it('returns last played track from history', () => {
    const store = usePlayerStore();
    const t1 = makeTrack('1');
    const t2 = makeTrack('2');
    store.setTrack(t1);
    store.setTrack(t2);
    const prev = store.prevTrack();
    expect(prev?.id).toBe('1');
  });
});

describe('playFromHistory', () => {
  it('pulls specific track from history and sets as current', () => {
    const store = usePlayerStore();
    const t1 = makeTrack('1');
    const t2 = makeTrack('2');
    const t3 = makeTrack('3');
    store.setTrack(t1);
    store.setTrack(t2);
    store.setTrack(t3);
    store.playFromHistory(1);
    expect(store.currentTrack?.id).toBe('1');
    expect(store.isPlaying).toBe(true);
  });
});

describe('favorites', () => {
  it('isFavorite returns true if path is in favorites', () => {
    // Ulubione należą do store ustawień; store player udostępnia ich
    // żywy widok tylko do odczytu, którego używają wszystkie widoki.
    useSettingsStore().favorites = ['/path/to/song.mp3'];
    const store = usePlayerStore();
    expect(store.isFavorite('/path/to/song.mp3')).toBe(true);
    expect(store.isFavorite('/other.mp3')).toBe(false);
    expect(store.favorites).toEqual(['/path/to/song.mp3']);
  });

  it('toggleFavorite adds and removes paths', async () => {
    const store = usePlayerStore();
    const path = '/music/test.mp3';
    await store.toggleFavorite(path);
    expect(store.favorites).toContain(path);
    await store.toggleFavorite(path);
    expect(store.favorites).not.toContain(path);
  });

  it('toggleFavorite persists through the settings store, not a second writer', async () => {
    const store = usePlayerStore();
    await store.toggleFavorite('/x.mp3');
    // Ulubione są ustawieniem, więc zapis przechodzi przez tę samą debounce'owaną
    // persystencję co wszystko inne. Bezpośrednie `settings:set` tutaj było drugim
    // pisarzem jednego klucza, niewidocznym dla resetu fabrycznego lub zaimportowanego profilu.
    expect((window as any).api.invoke).not.toHaveBeenCalledWith('settings:set', {
      favorites: ['/x.mp3']
    });
    const settings = useSettingsStore();
    expect(settings.favorites).toContain('/x.mp3');
  });

  it('a factory reset clears favourites with everything else', () => {
    // Powód, dla którego jest jeden pisarz: ścieżka resetu dociera teraz do ulubionych.
    const settings = useSettingsStore();
    settings.favorites = ['/keep.mp3'];
    settings.resetToDefaults();
    expect(settings.favorites).toEqual([]);
  });
});

describe('subtitles', () => {
  it('clearSubtitles resets subtitleTracks and activeSubtitleId', () => {
    const store = usePlayerStore();
    store.subtitleTracks = [
      {
        id: '1',
        label: 'Test',
        language: 'pl',
        format: 'srt',
        source: 'external',
        filePath: '/test.srt',
        content: ''
      }
    ];
    store.activeSubtitleId = '1';
    store.clearSubtitles();
    expect(store.subtitleTracks).toHaveLength(0);
    expect(store.activeSubtitleId).toBeNull();
  });

  it('setActiveSubtitle sets the active subtitle id', () => {
    const store = usePlayerStore();
    store.setActiveSubtitle('ext-1');
    expect(store.activeSubtitleId).toBe('ext-1');
    store.setActiveSubtitle(null);
    expect(store.activeSubtitleId).toBeNull();
  });

  it('loadSubtitles fetches external and embedded subtitles', async () => {
    const store = usePlayerStore();
    const api = (window as any).api;
    api.findExternalSubtitles.mockResolvedValue([
      { path: '/sub.srt', name: 'sub.srt', format: 'srt' }
    ]);
    api.readSubtitleFile.mockResolvedValue('1\n00:00:01,000 --> 00:00:02,000\nHello');
    api.listEmbeddedSubtitles.mockResolvedValue([{ index: 0, language: 'eng', title: 'English' }]);

    await store.loadSubtitles('/video/test.mp4');

    expect(store.subtitleTracks.length).toBeGreaterThanOrEqual(2);
    expect(store.subtitleTracks.some((s) => s.source === 'external')).toBe(true);
    expect(store.subtitleTracks.some((s) => s.source === 'embedded')).toBe(true);
  });
});

describe('resume prompt', () => {
  it('showResumePrompt sets resumePrompt', () => {
    const store = usePlayerStore();
    store.showResumePrompt('/path', 42);
    expect(store.resumePrompt).toEqual({ path: '/path', position: 42 });
  });

  it('clearResumePrompt clears resumePrompt', () => {
    const store = usePlayerStore();
    store.showResumePrompt('/path', 42);
    store.clearResumePrompt();
    expect(store.resumePrompt).toBeNull();
  });
});

describe('cover cache', () => {
  it('getCover returns null result for uncached path', () => {
    const store = usePlayerStore();
    expect(store.getCover('/unknown.mp3')).toEqual({ type: null, data: null });
  });

  it('invalidateCoverCache removes cached entry after loadCover', () => {
    const store = usePlayerStore();
    store.loadCover('/test.mp3');
    store.invalidateCoverCache('/test.mp3');
    expect(store.getCover('/test.mp3')).toEqual({ type: null, data: null });
  });

  it('enrichTrack seeds cover cache with the stream thumbnail', async () => {
    const store = usePlayerStore();
    const stream: MediaFile = {
      id: 'yt:abc123',
      name: 'Stream',
      path: 'https://rr1.sn-abc.googlevideo.com/videoplayback?x=1',
      extension: '',
      mimeType: 'audio/mp4',
      size: 0,
      type: 'stream',
      thumbnail: 'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
      addedAt: Date.now(),
      playCount: 0
    };
    await store.enrichTrack(stream);
    expect(store.getCover(stream.path)).toEqual({
      type: 'image',
      data: 'https://i.ytimg.com/vi/abc123/hqdefault.jpg'
    });
  });

  it('addToQueueMultiple enriches every stream track', async () => {
    const store = usePlayerStore();
    const streams: MediaFile[] = ['a', 'b', 'c'].map((id) => ({
      id: `yt:${id}`,
      name: `Stream ${id}`,
      path: `https://googlevideo.com/${id}`,
      extension: '',
      mimeType: 'audio/mp4',
      size: 0,
      type: 'stream' as const,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      addedAt: Date.now(),
      playCount: 0
    }));
    store.addToQueueMultiple(streams);
    await Promise.resolve();
    for (const s of streams) {
      expect(store.getCover(s.path)).toEqual({ type: 'image', data: s.thumbnail });
    }
  });
});

describe('streamPending', () => {
  it('is settable and clearable (display-only pending stream track)', () => {
    const store = usePlayerStore();
    const pending: MediaFile = {
      id: 'yt:abc',
      name: 'Pending stream',
      path: '',
      extension: '',
      mimeType: 'audio/mp4',
      type: 'stream',
      size: 0,
      addedAt: Date.now(),
      playCount: 0
    };
    store.streamPending = pending;
    expect(store.streamPending?.id).toBe('yt:abc');
    expect(store.currentTrack).toBeNull();
    store.streamPending = null;
    expect(store.streamPending).toBeNull();
  });
});

describe('recordPlay (playCount/lastPlayed)', () => {
  it('increments playCount and sets lastPlayed when track is in library', () => {
    const library = useLibraryStore();
    library.addTrack(makeTrack('lib1'));
    const store = usePlayerStore();
    store.setTrack(makeTrack('lib1'));
    const track = library.tracks[0]!;
    expect(track.playCount).toBe(1);
    expect(track.lastPlayed).toBeGreaterThan(0);
  });

  it('does not touch library when track is not there', () => {
    const library = useLibraryStore();
    library.addTrack(makeTrack('lib1'));
    const store = usePlayerStore();
    store.setTrack(makeTrack('foreign'));
    expect(library.tracks[0]!.playCount).toBe(0);
  });

  it('records via prevTrack and playFromHistory too', () => {
    const library = useLibraryStore();
    library.addTrack(makeTrack('a'));
    library.addTrack(makeTrack('b'));
    library.addTrack(makeTrack('c'));
    const store = usePlayerStore();
    store.setTrack(makeTrack('a'));
    store.setTrack(makeTrack('b'));
    store.setTrack(makeTrack('c'));
    store.prevTrack();
    store.playFromHistory(0);
    expect(library.tracks[0]!.playCount).toBe(2);
    expect(library.tracks[1]!.playCount).toBe(2);
    expect(library.tracks[2]!.playCount).toBe(1);
  });
});

describe('core shell bridge', () => {
  let originalApi: unknown;

  beforeEach(() => {
    core.enabled = true;
    originalApi = (window as unknown as { api?: unknown }).api;
  });

  afterEach(() => {
    (window as unknown as { api?: unknown }).api = originalApi;
  });

  it('derives hasTrack and progress', () => {
    const store = usePlayerStore();
    expect(store.hasTrack).toBe(false);
    expect(store.progress).toBe(0);

    store.currentTrack = makeTrack('a');
    store.duration = 10;
    store.currentTime = 4;

    expect(store.hasTrack).toBe(true);
    expect(store.progress).toBeCloseTo(0.4);
  });

  it('forwards queue mutations to Core', () => {
    const store = usePlayerStore();
    const a = makeTrack('a');
    const b = makeTrack('b');

    store.addToQueue(a);
    store.addToQueueMultiple([b]);
    store.reorderQueue(0, 1);
    store.insertInQueue(0, makeTrack('c'));
    store.removeFromQueue(0);
    store.clearQueue();

    const types = core.send.mock.calls.map(([command]) => command.type);
    expect(types).toEqual(['setQueue', 'setQueue', 'setQueue', 'setQueue', 'setQueue', 'setQueue']);
    expect(core.send.mock.calls[0][0].queue.map((t: MediaFile) => t.id)).toEqual(['a']);
  });

  it('sends load commands instead of mutating local state', () => {
    const store = usePlayerStore();
    const track = makeTrack('a');

    store.setTrack(track, { resume: true });

    expect(store.currentTrack).toBeNull();
    expect(core.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'load',
        resume: true,
        track: expect.objectContaining({ id: 'a' })
      })
    );
  });

  it('rejects image tracks in core mode', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const store = usePlayerStore();
    const image = { ...makeTrack('img'), type: 'image' as const };

    store.setTrack(image);

    expect(core.send).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('core-shell', 'image playback is not supported');
    warn.mockRestore();
  });

  it('forward transport commands to Core and still update local state', () => {
    const store = usePlayerStore();

    store.clearTrack();
    store.play();
    store.pause();
    store.togglePlay();
    store.seek(12);
    store.toggleShuffle();
    store.cycleRepeat();
    store.recordExternalPlay(makeTrack('played'));
    store.setVolume(2);
    store.toggleMute();

    const types = core.send.mock.calls.map(([command]) => command.type);
    expect(types).toEqual([
      'clear',
      'play',
      'pause',
      'toggle',
      'seek',
      'toggleShuffle',
      'cycleRepeat',
      'setVolume',
      'toggleMute'
    ]);
    expect(core.send).toHaveBeenCalledWith({ type: 'seek', time: 12 });
    expect(core.send).toHaveBeenCalledWith({ type: 'setVolume', value: 1 });
    expect(store.volume).toBe(1);
    expect(store.isMuted).toBe(true);
  });

  it('seeks the local video element for video tracks', () => {
    const store = usePlayerStore();
    const video = document.createElement('video');
    document.body.append(video);
    setPlayerVideoElement(video);
    store.currentTrack = { ...makeTrack('v'), type: 'video' };

    store.seek(33);

    expect(video.currentTime).toBe(33);
    setPlayerVideoElement(null);
    document.body.innerHTML = '';
  });

  it('returns null for next/prev and forwards history and PiP commands', () => {
    const store = usePlayerStore();

    expect(store.nextTrack()).toBeNull();
    expect(store.prevTrack()).toBeNull();
    store.playFromHistory(3);
    store.enterPiP(20);
    store.exitPiP(30);
    store.toggleSubtitlePanel();
    store.showResumePrompt('D:/a.mp3', 40);
    expect(store.resumePrompt).toEqual({ path: 'D:/a.mp3', position: 40 });
    store.clearResumePrompt();
    expect(store.resumePrompt).toBeNull();

    expect(core.send).toHaveBeenCalledWith({ type: 'next' });
    expect(core.send).toHaveBeenCalledWith({ type: 'prev' });
    expect(core.send).toHaveBeenCalledWith({ type: 'playFromHistory', index: 3 });
    expect(core.send).toHaveBeenCalledWith({ type: 'setPip', active: true, time: 20 });
    expect(core.send).toHaveBeenCalledWith({ type: 'setPip', active: false, time: 30 });
    expect(store.pipActive).toBe(false);
  });

  it('grants media access once per directory and retries on failure', async () => {
    const grant = vi.fn().mockResolvedValue(true);
    (window as unknown as { api?: unknown }).api = { grantMediaAccess: grant };
    const store = usePlayerStore();

    store.setTrack({ ...makeTrack('a'), path: '/music/a.mp3' });
    store.setTrack({ ...makeTrack('b'), path: '/music/b.mp3' });
    expect(grant).toHaveBeenCalledTimes(1);

    grant.mockResolvedValueOnce(false);
    store.setTrack({ ...makeTrack('c'), path: '/other/c.mp3' });
    await Promise.resolve();
    store.setTrack({ ...makeTrack('d'), path: '/other/d.mp3' });
    expect(grant).toHaveBeenCalledTimes(3);
  });

  it('retries after a rejected grant and skips streams', async () => {
    const grant = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue(true);
    (window as unknown as { api?: unknown }).api = { grantMediaAccess: grant };
    const store = usePlayerStore();

    store.setTrack({ ...makeTrack('a'), path: '/reject/a.mp3' });
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    store.setTrack({ ...makeTrack('b'), path: '/reject/b.mp3' });
    expect(grant).toHaveBeenCalledTimes(2);

    grant.mockClear();
    store.setTrack({ ...makeTrack('s'), type: 'stream', path: 'yt:abc' });
    expect(grant).not.toHaveBeenCalled();
  });

  it('tolerates a bridge without grantMediaAccess', async () => {
    (window as unknown as { api?: unknown }).api = {};
    const store = usePlayerStore();

    store.setTrack({ ...makeTrack('a'), path: '/nogrant/a.mp3' });
    await Promise.resolve();
    store.setTrack({ ...makeTrack('b'), path: '/nogrant/b.mp3' });

    expect(core.send).toHaveBeenCalled();
  });
});
