import { describe, it, expect, beforeEach } from 'vitest';
import { nextTick } from 'vue';
import { setActivePinia, createPinia } from 'pinia';
import { useExplorerStore } from '../explorer';
import { useSettingsStore } from '../settings';
import { VIEW_MODES } from '@renderer/types/explorer';
import type { FileItem } from '@renderer/types/explorer';

function setupStore() {
  const store = useExplorerStore();
  store.addTab('/a');
  store.addTab('/b');
  store.addTab('/c');
  return store;
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('explorer reorderTab', () => {
  it('moves a tab to a later position', () => {
    const store = setupStore();
    store.reorderTab(0, 2);
    expect(store.tabs.map((t) => t.path)).toEqual(['/b', '/c', '/a']);
  });

  it('moves a tab to an earlier position', () => {
    const store = setupStore();
    store.reorderTab(2, 0);
    expect(store.tabs.map((t) => t.path)).toEqual(['/c', '/a', '/b']);
  });

  it('is a no-op when from === to', () => {
    const store = setupStore();
    store.reorderTab(1, 1);
    expect(store.tabs.map((t) => t.path)).toEqual(['/a', '/b', '/c']);
  });

  it('keeps the active tab following the moved tab', () => {
    const store = setupStore();
    store.switchTab(0);
    store.reorderTab(0, 2);
    expect(store.activeTabIndex).toBe(2);
    expect(store.tabs[2].path).toBe('/a');
  });

  it('adjusts active index when moving a non-active tab across it', () => {
    const store = setupStore();
    store.switchTab(1); // aktywna = '/b'
    store.reorderTab(2, 0); // '/c' przeniesiona na przód
    expect(store.tabs.map((t) => t.path)).toEqual(['/c', '/a', '/b']);
    expect(store.activeTabIndex).toBe(2);
  });
});

describe('explorer drive list vs drive root', () => {
  it('treats the empty path as the drive list', () => {
    const store = useExplorerStore();
    store.navigateTo('');
    expect(store.isDriveList).toBe(true);
    expect(store.canGoUp).toBe(false);
  });

  it('treats a drive root as a regular folder listing', () => {
    const store = useExplorerStore();
    store.navigateTo('D:\\Music');
    expect(store.isDriveList).toBe(false);

    store.goUp();
    expect(store.currentPath).toBe('D:');
    expect(store.isDriveList).toBe(false);
    expect(store.canGoUp).toBe(true);
  });

  it('goes up from a drive root back to the drive list', () => {
    const store = useExplorerStore();
    store.navigateTo('D:\\Music');
    store.goUp(); // D:\Music -> D:
    store.goUp(); // D: -> lista dysków

    expect(store.currentPath).toBe('');
    expect(store.isDriveList).toBe(true);
    expect(store.canGoUp).toBe(false);
  });
});

function file(path: string): FileItem {
  return {
    name: path,
    path,
    isDirectory: false,
    size: 1,
    modifiedAt: 0,
    createdAt: 0,
    extension: 'mp3',
    mimeType: 'audio/mpeg'
  };
}

describe('explorer history', () => {
  it('walks back and forward through visited folders', () => {
    const store = useExplorerStore();
    store.navigateTo('/a');
    store.navigateTo('/b');
    store.navigateTo('/c');

    expect(store.canGoBack).toBe(true);
    expect(store.canGoForward).toBe(false);

    store.goBack();
    expect(store.currentPath).toBe('/b');
    expect(store.canGoForward).toBe(true);

    store.goForward();
    expect(store.currentPath).toBe('/c');
  });

  it('does nothing at the ends of the history', () => {
    const store = useExplorerStore();

    store.goUp();
    expect(store.currentPath).toBe('');

    store.goBack();
    expect(store.currentPath).toBe('');

    store.navigateTo('/only');
    store.goForward();
    expect(store.currentPath).toBe('/only');
  });

  it('drops forward history when navigating from the past', () => {
    const store = useExplorerStore();
    store.navigateTo('/a');
    store.navigateTo('/b');
    store.navigateTo('/c');
    store.goBack();

    store.navigateTo('/d');

    expect(store.history).toEqual(['/a', '/b', '/d']);
    expect(store.historyIndex).toBe(2);
    expect(store.canGoForward).toBe(false);
  });

  it('clears the selection when navigating', () => {
    const store = useExplorerStore();
    store.files = [file('/a/one.mp3')];
    store.selectAll();
    expect(store.selectedCount).toBe(1);

    store.navigateTo('/b');

    expect(store.selectedCount).toBe(0);
  });
});

describe('explorer selection', () => {
  it('toggles, selects all and clears paths', () => {
    const store = useExplorerStore();
    store.files = [file('/a/one.mp3'), file('/a/two.mp3')];

    store.toggleSelect('/a/one.mp3');
    expect(store.selectedFiles.has('/a/one.mp3')).toBe(true);
    store.toggleSelect('/a/one.mp3');
    expect(store.selectedFiles.has('/a/one.mp3')).toBe(false);

    store.selectAll();
    expect(store.selectedCount).toBe(2);

    store.clearSelection();
    expect(store.selectedCount).toBe(0);
  });
});

describe('explorer view and sorting', () => {
  it('cycles view modes in both directions', () => {
    const store = useExplorerStore();
    store.setViewMode(VIEW_MODES[0]);

    store.prevViewMode();
    expect(store.viewMode).toBe(VIEW_MODES[VIEW_MODES.length - 1]);

    store.nextViewMode();
    expect(store.viewMode).toBe(VIEW_MODES[0]);

    store.setViewMode('details');
    expect(store.viewMode).toBe('details');
  });

  it('toggles the order of the active field and switches fields', () => {
    const store = useExplorerStore();
    store.toggleSort('name');
    const firstOrder = store.sortOrder;
    store.toggleSort('name');
    expect(store.sortOrder).not.toBe(firstOrder);

    store.toggleSort('size');
    expect(store.sortBy).toBe('size');
    expect(store.sortOrder).toBe('asc');
  });

  it('persists view mode and sorting changes', async () => {
    const store = useExplorerStore();
    const settings = useSettingsStore();

    store.setViewMode('large');
    await nextTick();
    expect(settings.explorer.viewMode).toBe('large');

    store.toggleSort('size');
    await nextTick();
    expect(settings.explorer.sortBy).toBe('size');
    expect(settings.explorer.sortOrder).toBe('asc');

    store.toggleSort('size');
    await nextTick();
    expect(settings.explorer.sortOrder).toBe('desc');
  });

  it('shows the raw order while files are loading', () => {
    const store = useExplorerStore();
    store.files = [file('/b.mp3'), file('/a.mp3')];
    store.isLoading = true;

    expect(store.sortedFiles.map((item) => item.path)).toEqual(['/b.mp3', '/a.mp3']);

    store.isLoading = false;
    expect(store.sortedFiles.map((item) => item.path)).toEqual(['/a.mp3', '/b.mp3']);
  });
});

describe('explorer incremental file mutations', () => {
  it('removes files and clears their selection', () => {
    const store = useExplorerStore();
    store.currentPath = '/dir';
    store.files = [file('/dir/a.mp3'), file('/dir/b.mp3')];
    store.selectedFiles.add('/dir/a.mp3');
    store.selectedFiles.add('/dir/b.mp3');

    store.removeFiles(['/dir/a.mp3', '/dir/missing.mp3']);
    expect(store.files.map((item) => item.path)).toEqual(['/dir/b.mp3']);
    expect(store.selectedFiles.has('/dir/a.mp3')).toBe(false);
    expect(store.selectedFiles.has('/dir/b.mp3')).toBe(true);

    store.removeFiles([]);
    expect(store.files).toHaveLength(1);
  });

  it('upserts files by path while preserving order', () => {
    const store = useExplorerStore();
    store.files = [file('/dir/a.mp3'), file('/dir/b.mp3')];
    const replaced = { ...file('/dir/a.mp3'), size: 99 };
    store.upsertFiles([replaced, file('/dir/c.mp3'), {} as never]);

    expect(store.files.map((item) => [item.path, item.size])).toEqual([
      ['/dir/a.mp3', 99],
      ['/dir/b.mp3', 1],
      ['/dir/c.mp3', 1]
    ]);
    store.upsertFiles([]);
  });

  it('adds directories once and silently ignores duplicates', () => {
    const store = useExplorerStore();
    const created = store.addDirectory('/dir/New Folder', ' New Folder ');
    expect(created).toMatchObject({
      name: 'New Folder',
      path: '/dir/New Folder',
      isDirectory: true,
      size: 0,
      extension: ''
    });
    expect(created?.createdAt).toBeGreaterThan(0);

    expect(store.addDirectory('/dir/New Folder')).toBeUndefined();
    expect(store.addDirectory('')).toBeUndefined();
    expect(store.addDirectory('/dir/nameless')?.name).toBe('nameless');
  });

  it('renames a file in place and moves its selection', () => {
    const store = useExplorerStore();
    store.currentPath = '/dir';
    store.files = [file('/dir/a.mp3'), file('/dir/b.mp3')];
    store.selectedFiles.add('/dir/a.mp3');

    const renamed = store.renameFile('/dir/a.mp3', 'song.FLAC', '/dir/song.FLAC');
    expect(renamed).toMatchObject({
      name: 'song.FLAC',
      path: '/dir/song.FLAC',
      extension: '.flac'
    });
    expect(store.files.map((item) => item.path)).toEqual(['/dir/song.FLAC', '/dir/b.mp3']);
    expect(store.selectedFiles.has('/dir/a.mp3')).toBe(false);
    expect(store.selectedFiles.has('/dir/song.FLAC')).toBe(true);

    const directory = { ...file('/dir/Folder'), isDirectory: true, extension: '' };
    store.upsertFiles([directory]);
    expect(store.renameFile('/dir/Folder', 'Renamed')).toMatchObject({
      name: 'Renamed',
      path: '/dir/Renamed',
      extension: ''
    });

    expect(store.renameFile('/dir/missing', 'x.mp3')).toBeUndefined();
    expect(store.renameFile('/dir/song.FLAC', '   ')).toBeUndefined();
    expect(store.renameFile('/dir/b.mp3', 'c.mp3')?.path).toBe('/dir/c.mp3');
  });

  it('applies transfers locally only for the current directory', () => {
    const store = useExplorerStore();
    store.currentPath = '/dir';
    store.files = [file('/dir/a.mp3'), file('/dir/keep.mp3')];
    const incoming = file('/dir/copy.mp3');
    const movedOut = {
      from: '/dir/a.mp3',
      to: '/other/a.mp3',
      item: file('/other/a.mp3')
    };

    store.applyTransfer([{ from: '/dir/a.mp3', to: '/dir/copy.mp3', item: incoming }], 'copy');
    expect(store.files.map((item) => item.path)).toEqual([
      '/dir/a.mp3',
      '/dir/keep.mp3',
      '/dir/copy.mp3'
    ]);

    store.applyTransfer([movedOut], 'move');
    expect(store.files.map((item) => item.path)).toEqual(['/dir/keep.mp3', '/dir/copy.mp3']);
    store.applyTransfer([], 'move');
    store.applyTransfer(undefined as never, 'move');
  });

  it('normalizes roots, trailing separators and relative paths', () => {
    const store = useExplorerStore();
    store.files = [file('/a.mp3')];
    store.currentPath = '/';
    store.applyRemoteChanges({ upserted: [file('/a.mp3')] });
    expect(store.files.map((item) => item.path)).toEqual(['/a.mp3']);

    store.currentPath = 'C:/dir/';
    store.applyRemoteChanges({ upserted: [file('C:/dir/b.mp3')] });
    expect(store.files.some((item) => item.path === 'C:/dir/b.mp3')).toBe(true);

    store.currentPath = 'C:';
    store.applyRemoteChanges({ upserted: [file('relative.mp3')] });
    expect(store.files.some((item) => item.path === 'relative.mp3')).toBe(false);

    store.currentPath = '';
    store.applyTransfer([{ from: '/a.mp3', to: '/b.mp3', item: file('/b.mp3') }], 'move');
    expect(store.files.some((item) => item.path === '/b.mp3')).toBe(false);
  });

  it('applies remote changes only to files in the current directory', () => {
    const store = useExplorerStore();
    store.currentPath = '/dir';
    store.files = [file('/dir/a.mp3'), file('/dir/b.mp3')];

    store.applyRemoteChanges({
      removed: ['/dir/a.mp3', 42 as never],
      upserted: [file('/dir/b.mp3'), file('/other/c.mp3'), {} as never]
    });
    expect(store.files.map((item) => item.path)).toEqual(['/dir/b.mp3']);

    store.applyRemoteChanges(null);
    store.applyRemoteChanges({ upserted: [file('/dir/c.mp3')] });
    expect(store.files.map((item) => item.path)).toEqual(['/dir/b.mp3', '/dir/c.mp3']);
  });
});
