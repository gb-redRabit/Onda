import { describe, expect, it } from 'vitest';
import { readdir, readFile } from 'fs/promises';
import { join, resolve } from 'path';
import vm from 'node:vm';
import type { PluginManifest } from '../../../shared/types/ipc';

// Przykłady są kodem dostarczanym użytkownikowi, a nie częścią bundla TS, więc
// syntax-check ich nie uruchamia. Ten test wykonuje każdy hook i komendę na
// atrapie `api` z egzekwowaniem uprawnień — łapie literówki, brakujące
// permissions i błędy w łańcuchach Promise.

const EXAMPLES = resolve(__dirname, '../../../../resources/plugins-examples');

const TRACK = {
  id: 't1',
  path: 'D:/music/a.mp3',
  title: 'A',
  artist: 'Artist',
  album: 'Album',
  duration: 180,
  isOnline: false
};

const HOOK_PAYLOADS: Record<string, unknown> = {
  'app:start': {},
  'app:stop': {},
  'track:play': TRACK,
  'track:timeupdate': {
    position: 10,
    duration: 180,
    progress: 0.05,
    rate: 1,
    playing: true,
    track: TRACK
  },
  'track:end': TRACK,
  'track:queued': TRACK,
  'library:scan': { count: 2 },
  'download:start': { id: 'd1', title: 'D' },
  'download:complete': { id: 'd1', title: 'D' },
  'download:error': { id: 'd1', title: 'D', error: 'x' }
};

function apiFor(
  manifest: PluginManifest,
  storage: Map<string, unknown> = new Map<string, unknown>()
) {
  const perms = manifest.permissions;
  const hooks = new Map<string, (payload: unknown) => unknown>();
  const commands: Array<{ id: string; action?: (payload: unknown) => unknown }> = [];
  const calls: Array<{ name: string; args?: unknown }> = [];
  const settings = new Map((manifest.settings ?? []).map((field) => [field.key, field.default]));

  function require(perm: 'storage' | 'notifications' | 'player' | 'visual' | 'network'): void {
    if (!perms[perm]) throw new Error(`permission-denied:${perm}`);
  }

  return {
    hooks,
    commands,
    calls,
    storage,
    api: {
      log: { info() {}, warn() {}, error() {} },
      on(name: string, cb: (payload: unknown) => unknown) {
        hooks.set(name, cb);
      },
      off(name: string) {
        hooks.delete(name);
      },
      registerCommand(cmd: { id: string; action?: (payload: unknown) => unknown }) {
        commands.push(cmd);
        return () => undefined;
      },
      storage: {
        keys: async () => {
          require('storage');
          return [...storage.keys()];
        },
        get: async (key: string) => {
          require('storage');
          return storage.has(key) ? storage.get(key) : null;
        },
        set: async (key: string, value: unknown) => {
          require('storage');
          storage.set(key, value);
          return true;
        },
        remove: async (key: string) => {
          require('storage');
          storage.delete(key);
          return true;
        }
      },
      settings: {
        get: async (key: string) => (settings.has(key) ? settings.get(key) : null),
        set: async (key: string, value: unknown) => {
          if (!(manifest.settings ?? []).some((field) => field.key === key)) {
            throw new Error('setting-unknown');
          }
          settings.set(key, value);
          return true;
        }
      },
      query: async (name: string) => {
        if (name === 'player:status') {
          return {
            currentTrack: TRACK,
            isPlaying: true,
            volume: 0.8,
            shuffle: false,
            repeat: 'none',
            queueLength: 1
          };
        }
        if (name === 'player:progress') {
          return {
            position: 10,
            duration: 180,
            progress: 0.05,
            rate: 1,
            playing: true,
            track: TRACK
          };
        }
        if (name === 'player:spectrum') {
          require('visual');
          return { bins: new Array(64).fill(0.2), available: true };
        }
        if (name === 'library:count') return { tracks: 2, audio: 2, playlists: 0 };
        if (name === 'library:search') {
          return {
            tracks: [
              {
                path: 'D:/music/b.mp3',
                title: 'B',
                artist: 'Artist',
                album: 'Album',
                duration: 120
              }
            ]
          };
        }
        throw new Error(`unknown-query:${name}`);
      },
      action: async (name: string, args?: { tracks?: unknown[] }) => {
        calls.push({ name, args });
        if (name === 'notify') {
          require('notifications');
          return true;
        }
        if (name.startsWith('player:') || name === 'track:toggleFavorite') {
          require('player');
          if (name === 'player:enqueue') return args?.tracks?.length ?? 0;
          return true;
        }
        throw new Error(`unknown-action:${name}`);
      },
      notify: async () => {
        require('notifications');
        return true;
      },
      fetch: async (url: string) => {
        require('network');
        if (url.includes('httpbin')) return { ok: true, status: 200, data: { url } };
        return {
          ok: true,
          status: 200,
          data: {
            recordings: [
              {
                title: 'A',
                length: 180_000,
                'artist-credit': [{ name: 'Artist' }],
                releases: [
                  { title: 'Album', 'release-group': { 'first-release-date': '2020-01-01' } }
                ]
              }
            ]
          }
        };
      },
      visual: async () => {
        require('visual');
        return true;
      },
      ui: {
        set: async () => {
          require('visual');
          return true;
        },
        clear: async () => {
          require('visual');
          return true;
        }
      }
    }
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function loadExample(
  dir: string,
  id: string,
  storage: Map<string, unknown> = new Map<string, unknown>()
) {
  const manifest = JSON.parse(
    await readFile(join(dir, id, 'manifest.json'), 'utf-8')
  ) as PluginManifest;
  const code = await readFile(join(dir, id, manifest.entry), 'utf-8');
  const bundle = apiFor(manifest, storage);
  const sandbox: Record<string, unknown> = {
    api: bundle.api,
    self: { postMessage() {} },
    // Timery są przechwytywane, nie wykonywane: test ma skończyć się natychmiast.
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    setInterval: () => 0,
    clearInterval: () => undefined
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: `${id}/index.js` });
  return bundle;
}

async function runExample(dir: string, id: string): Promise<string[]> {
  const errors: string[] = [];
  const { hooks, commands } = await loadExample(dir, id);

  for (const [name, callback] of hooks) {
    try {
      await callback(HOOK_PAYLOADS[name] ?? {});
      await flush();
    } catch (e) {
      errors.push(`hook ${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  for (const command of commands) {
    if (typeof command.action !== 'function') continue;
    try {
      await command.action(TRACK);
      await flush();
    } catch (e) {
      errors.push(`command ${command.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return errors;
}

describe('bundled plugin examples runtime', () => {
  it('runs every hook and command with manifest permissions enforced', async () => {
    const entries = await readdir(EXAMPLES, { withFileTypes: true });
    const failures: string[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const errors = await runExample(EXAMPLES, entry.name);
      for (const error of errors) failures.push(`${entry.name}: ${error}`);
    }
    expect(failures).toEqual([]);
  });

  it('auto-fade restores the volume when seeking back or when the plugin stops', async () => {
    const { hooks, calls, storage } = await loadExample(EXAMPLES, 'auto-fade');
    const play = hooks.get('track:play');
    const update = hooks.get('track:timeupdate');
    const stop = hooks.get('app:stop');
    expect(play).toBeDefined();
    expect(update).toBeDefined();
    expect(stop).toBeDefined();

    await play?.(TRACK);
    await update?.({ position: 95, duration: 100, track: TRACK });
    const faded = calls.filter((call) => call.name === 'player:setVolume').at(-1);
    expect((faded?.args as { volume: number }).volume).toBeLessThan(0.8);
    expect(storage.has('fadeState')).toBe(true);

    await update?.({ position: 40, duration: 100, track: TRACK });
    const restored = calls.filter((call) => call.name === 'player:setVolume').at(-1);
    expect((restored?.args as { volume: number }).volume).toBe(0.8);
    expect(storage.has('fadeState')).toBe(false);

    await update?.({ position: 95, duration: 100, track: TRACK });
    await stop?.({});
    const stopped = calls.filter((call) => call.name === 'player:setVolume').at(-1);
    expect((stopped?.args as { volume: number }).volume).toBe(0.8);
    expect(storage.has('fadeState')).toBe(false);
  });

  it('auto-fade restores a persisted fade after a restart', async () => {
    const storage = new Map<string, unknown>();
    const first = await loadExample(EXAMPLES, 'auto-fade', storage);
    await first.hooks.get('track:play')?.(TRACK);
    await first.hooks.get('track:timeupdate')?.({ position: 95, duration: 100, track: TRACK });
    expect(storage.get('fadeState')).toMatchObject({ from: 0.8 });

    const second = await loadExample(EXAMPLES, 'auto-fade', storage);
    await second.hooks.get('app:start')?.({});
    const restored = second.calls.filter((call) => call.name === 'player:setVolume').at(-1);
    expect((restored?.args as { volume: number }).volume).toBe(0.8);
    expect(storage.has('fadeState')).toBe(false);
  });

  it('auto-fade ignores a stale persisted fade', async () => {
    const storage = new Map<string, unknown>([
      ['fadeState', { from: 0.8, at: Date.now() - 25 * 60 * 60 * 1000 }]
    ]);
    const { hooks, calls } = await loadExample(EXAMPLES, 'auto-fade', storage);

    await hooks.get('app:start')?.({});

    expect(calls.filter((call) => call.name === 'player:setVolume')).toEqual([]);
    expect(storage.has('fadeState')).toBe(false);
  });

  it('sleep-timer restores a persisted fade when the timer is over', async () => {
    const storage = new Map<string, unknown>([['state', { endsAt: 0, fadeFrom: 0.8 }]]);
    const { hooks, calls, storage: state } = await loadExample(EXAMPLES, 'sleep-timer', storage);

    await hooks.get('app:start')?.({});

    const restored = calls.filter((call) => call.name === 'player:setVolume').at(-1);
    expect((restored?.args as { volume: number }).volume).toBe(0.8);
    expect((state.get('state') as { fadeFrom?: number }).fadeFrom).toBeUndefined();
  });
});
