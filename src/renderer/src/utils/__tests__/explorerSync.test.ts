import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyExplorerTransfer, notifyExplorerChanges, transferChangeSet } from '../explorerSync';

const item = (path: string) => ({
  name: path.split('/').pop() || path,
  path,
  isDirectory: false,
  size: 1,
  modifiedAt: 0,
  createdAt: 0,
  extension: '.mp3'
});

const send = vi.fn();
const applyTransfer = vi.fn();

function explorer() {
  return { applyTransfer } as never;
}

beforeEach(() => {
  send.mockReset();
  applyTransfer.mockReset();
  (window as { api?: unknown }).api = { send };
});

afterEach(() => {
  delete (window as { api?: unknown }).api;
});

describe('notifyExplorerChanges', () => {
  it('sends compact change sets to the main process', () => {
    const upserted = [item('/dir/a.mp3')];
    notifyExplorerChanges({ removed: ['/dir/old.mp3'], upserted });

    expect(send).toHaveBeenCalledWith('explorer:changed', {
      removed: ['/dir/old.mp3'],
      upserted
    });
  });

  it('normalizes missing arrays and ignores empty change sets', () => {
    notifyExplorerChanges({});
    notifyExplorerChanges({ removed: [], upserted: [] });
    expect(send).not.toHaveBeenCalled();

    notifyExplorerChanges({ upserted: [item('/dir/a.mp3')] });
    expect(send).toHaveBeenCalledWith('explorer:changed', {
      removed: [],
      upserted: [item('/dir/a.mp3')]
    });
  });

  it('does nothing when the bridge is unavailable', () => {
    delete (window as { api?: unknown }).api;
    expect(() => notifyExplorerChanges({ removed: ['/a'] })).not.toThrow();
    expect(() => notifyExplorerChanges({ removed: ['/a'] })).not.toThrow();
  });
});

describe('transferChangeSet', () => {
  it('turns copy results into upserts only', () => {
    const changes = [
      { from: '/src/a.mp3', to: '/dst/a.mp3', item: item('/dst/a.mp3') },
      { from: '/src/b.mp3', to: '/dst/b.mp3', item: null as never }
    ];
    expect(transferChangeSet(changes, 'copy')).toEqual({
      removed: [],
      upserted: [item('/dst/a.mp3')]
    });
  });

  it('removes sources on move and keeps all valid items', () => {
    const changes = [{ from: '/src/a.mp3', to: '/dst/a.mp3', item: item('/dst/a.mp3') }];
    expect(transferChangeSet(changes, 'move')).toEqual({
      removed: ['/src/a.mp3'],
      upserted: [item('/dst/a.mp3')]
    });
  });
});

describe('applyExplorerTransfer', () => {
  it('applies the result locally and notifies other windows', () => {
    const changes = [{ from: '/src/a.mp3', to: '/dst/a.mp3', item: item('/dst/a.mp3') }];
    const fallback = vi.fn();

    applyExplorerTransfer(explorer(), changes, 'move', fallback);

    expect(fallback).not.toHaveBeenCalled();
    expect(applyTransfer).toHaveBeenCalledWith(changes, 'move');
    expect(send).toHaveBeenCalledWith('explorer:changed', {
      removed: ['/src/a.mp3'],
      upserted: [item('/dst/a.mp3')]
    });
  });

  it('falls back to a full refresh when the bridge returns no change list', () => {
    const fallback = vi.fn();
    applyExplorerTransfer(explorer(), undefined, 'copy', fallback);
    applyExplorerTransfer(explorer(), null, 'move', fallback);

    expect(fallback).toHaveBeenCalledTimes(2);
    expect(applyTransfer).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
