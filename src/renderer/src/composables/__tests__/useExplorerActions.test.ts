import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileItem } from '@renderer/types/explorer';

// Akcje Eksploratora: mostek i budowa MediaFile są podstawione.
const state = vi.hoisted(() => ({
  invoke: vi.fn(),
  send: vi.fn(),
  grantMediaAccess: vi.fn(async () => true),
  buildMediaFile: vi.fn((input: Record<string, unknown>) => ({
    ...input,
    type: input.extension === '.mp4' ? 'video' : input.extension === '.jpg' ? 'image' : 'audio'
  })),
  t: vi.fn((key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key
  )
}));

vi.mock('@renderer/utils/explorerMedia', () => ({ buildMediaFile: state.buildMediaFile }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: state.t }) }));
vi.mock('@shared/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { useExplorerActions } = await import('../useExplorerActions');

function item(name: string, overrides: Partial<FileItem> = {}): FileItem {
  const extension = `.${name.split('.').pop()}`;
  return {
    name,
    path: `/dir/${name}`,
    extension,
    size: 10,
    mimeType: 'audio/mpeg',
    isDirectory: false,
    ...overrides
  } as FileItem;
}

const files = [
  item('a.mp3'),
  item('b.jpg'),
  item('c.mp4'),
  item('folder', { extension: undefined, isDirectory: true })
];

function setup(overrides: Record<string, unknown> = {}) {
  const selectedFiles = new Set<string>();
  const explorer = {
    selectedFiles,
    currentPath: '/dir',
    navigateTo: vi.fn(),
    loadFiles: vi.fn(),
    removeFiles: vi.fn(),
    applyTransfer: vi.fn(),
    renameFile: vi.fn((_oldPath: string, name: string, newPath: string) => ({
      name,
      path: newPath,
      isDirectory: false,
      size: 10,
      modifiedAt: 0,
      createdAt: 0,
      extension: '.mp3'
    })),
    clearSelection: vi.fn(() => selectedFiles.clear())
  };
  const fileClipboard = {
    items: [] as Array<{ path: string }>,
    action: null as 'copy' | 'cut' | null,
    setClipboard: vi.fn(),
    clear: vi.fn()
  };
  const player = { setTrack: vi.fn(), addToQueue: vi.fn() };
  const router = { push: vi.fn() };
  const ui = { notify: vi.fn() };
  const ctx = {
    explorer,
    fileClipboard,
    player,
    ui,
    t: state.t,
    router,
    filteredFiles: { value: files },
    showPrompt: vi.fn(async (): Promise<string | null> => null),
    showConfirm: vi.fn(async (): Promise<boolean> => false),
    openImageViewer: vi.fn(),
    openProperties: vi.fn(),
    openInWindow: vi.fn(),
    ...overrides
  };
  const actions = useExplorerActions(ctx as never);
  return { actions, ...ctx };
}

function key(keyName: string, overrides: Record<string, unknown> = {}): KeyboardEvent {
  const preventDefault = vi.fn();
  return {
    key: keyName,
    target: { tagName: 'DIV' },
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    preventDefault,
    ...overrides
  } as unknown as KeyboardEvent;
}

beforeEach(() => {
  state.invoke.mockReset();
  state.invoke.mockResolvedValue(undefined);
  state.grantMediaAccess.mockClear();
  state.send.mockReset();
  state.buildMediaFile.mockClear();
  state.t.mockClear();
  (window as { api?: unknown }).api = {
    invoke: state.invoke,
    send: state.send,
    grantMediaAccess: state.grantMediaAccess
  };
});

describe('playItem', () => {
  it('navigates into directories', async () => {
    const { actions, explorer, player } = setup();
    await actions.playItem(item('folder', { isDirectory: true, extension: undefined }));
    expect(explorer.navigateTo).toHaveBeenCalledWith('/dir/folder');
    expect(player.setTrack).not.toHaveBeenCalled();
  });

  it('opens image items in the viewer', async () => {
    const { actions, openImageViewer } = setup();
    await actions.playItem(item('b.jpg'));
    expect(openImageViewer).toHaveBeenCalledWith(1);
  });

  it('plays audio without navigation', async () => {
    const { actions, player, router } = setup();
    await actions.playItem(item('a.mp3'));

    expect(player.setTrack).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/dir/a.mp3', type: 'audio' })
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it('grants media access and opens the player for video', async () => {
    const { actions, player, router } = setup();
    await actions.playItem(item('c.mp4'));

    expect(state.grantMediaAccess).toHaveBeenCalledWith('/dir/c.mp4');
    expect(router.push).toHaveBeenCalledWith('/player');
    expect(player.setTrack).toHaveBeenCalledWith(expect.objectContaining({ type: 'video' }));
  });

  it('opens the player even when media access is rejected', async () => {
    state.grantMediaAccess.mockRejectedValueOnce(new Error('denied'));
    const { actions, player, router } = setup();

    await actions.playItem(item('c.mp4'));

    expect(player.setTrack).toHaveBeenCalledWith(expect.objectContaining({ type: 'video' }));
    expect(router.push).toHaveBeenCalledWith('/player');
  });

  it('ignores unsupported items', async () => {
    const { actions, player } = setup();
    await actions.playItem(item('file.txt'));
    expect(player.setTrack).not.toHaveBeenCalled();
  });
});

describe('queue and selection', () => {
  it('queues media only', () => {
    const { actions, player } = setup();
    actions.addToQueueItem(item('a.mp3'));
    actions.addToQueueItem(item('file.txt'));
    actions.addToQueueItem(item('no-ext', { extension: undefined }));

    expect(player.addToQueue).toHaveBeenCalledTimes(1);
  });

  it('copies and cuts selected paths', () => {
    const { actions, explorer, fileClipboard } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    explorer.selectedFiles.add('/dir/b.jpg');

    actions.copySelectedPaths();
    expect(fileClipboard.setClipboard).toHaveBeenCalledWith(['/dir/a.mp3', '/dir/b.jpg'], 'copy');

    actions.cutSelectedPaths();
    expect(fileClipboard.setClipboard).toHaveBeenLastCalledWith(
      ['/dir/a.mp3', '/dir/b.jpg'],
      'cut'
    );
  });

  it('does not touch the clipboard without a selection', () => {
    const { actions, fileClipboard } = setup();
    actions.copySelectedPaths();
    actions.cutSelectedPaths();
    expect(fileClipboard.setClipboard).not.toHaveBeenCalled();
  });
});

describe('deleting', () => {
  it('does nothing without selected files', async () => {
    const { actions, showConfirm } = setup();
    await actions.deleteSelected();
    expect(showConfirm).not.toHaveBeenCalled();
  });

  it('confirms a single deletion and removes it in place', async () => {
    const { actions, explorer, showConfirm } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showConfirm.mockResolvedValue(true);
    state.invoke.mockResolvedValue(true);

    await actions.deleteSelected();

    expect(showConfirm).toHaveBeenCalledWith(expect.stringContaining('explorer.deleteConfirm'));
    expect(state.invoke).toHaveBeenCalledWith('fs:delete', '/dir/a.mp3');
    expect(explorer.removeFiles).toHaveBeenCalledWith(['/dir/a.mp3']);
    expect(explorer.loadFiles).not.toHaveBeenCalled();
    expect(state.send).toHaveBeenCalledWith('explorer:changed', {
      removed: ['/dir/a.mp3'],
      upserted: []
    });
  });

  it('keeps files that failed to delete', async () => {
    const { actions, explorer, showConfirm } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showConfirm.mockResolvedValue(true);
    state.invoke.mockResolvedValue(false);

    await actions.deleteSelected();

    expect(explorer.removeFiles).not.toHaveBeenCalled();
    expect(state.send).not.toHaveBeenCalled();
  });

  it('confirms multiple deletions and stops when canceled', async () => {
    const { actions, explorer, showConfirm } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    explorer.selectedFiles.add('/dir/b.jpg');

    await actions.deleteSelected();
    expect(showConfirm).toHaveBeenCalledWith(
      expect.stringContaining('explorer.deleteMultipleConfirm')
    );
    expect(state.invoke).not.toHaveBeenCalled();

    showConfirm.mockResolvedValue(true);
    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'fs:quarantineMany') {
        return [
          { path: '/dir/a.mp3', ok: true, id: 'q-a' },
          { path: '/dir/b.jpg', ok: true, id: 'q-b' }
        ];
      }
      return undefined;
    });
    await actions.deleteSelected();
    expect(state.invoke).toHaveBeenCalledTimes(1);
    expect(state.invoke).toHaveBeenCalledWith('fs:quarantineMany', ['/dir/a.mp3', '/dir/b.jpg']);
    expect(explorer.removeFiles).toHaveBeenCalledWith(['/dir/a.mp3', '/dir/b.jpg']);
  });

  it('falls back to legacy boolean bridges for batch deletion', async () => {
    const { actions, explorer, showConfirm } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    explorer.selectedFiles.add('/dir/b.jpg');
    showConfirm.mockResolvedValue(true);
    state.invoke.mockResolvedValue(true);

    await actions.deleteSelected();

    expect(state.invoke).toHaveBeenCalledWith('fs:quarantineMany', ['/dir/a.mp3', '/dir/b.jpg']);
    expect(state.invoke).toHaveBeenCalledWith('fs:delete', '/dir/a.mp3');
    expect(explorer.removeFiles).toHaveBeenCalledWith(['/dir/a.mp3', '/dir/b.jpg']);
  });

  it('deletes one item after confirmation', async () => {
    const { actions, explorer, showConfirm } = setup();
    showConfirm.mockResolvedValue(true);
    state.invoke.mockResolvedValue(true);

    await actions.deleteItem(item('a.mp3'));

    expect(state.invoke).toHaveBeenCalledWith('fs:delete', '/dir/a.mp3');
    expect(explorer.removeFiles).toHaveBeenCalledWith(['/dir/a.mp3']);
    expect(explorer.loadFiles).not.toHaveBeenCalled();
  });
});

describe('renaming', () => {
  it('keeps a single item that failed to delete', async () => {
    const { actions, explorer, showConfirm } = setup();
    showConfirm.mockResolvedValue(true);
    state.invoke.mockResolvedValue(false);

    await actions.deleteItem(item('a.mp3'));

    expect(explorer.removeFiles).not.toHaveBeenCalled();
    expect(state.send).not.toHaveBeenCalled();
  });

  it('derives the renamed path when the bridge omits it', async () => {
    const { actions, explorer, showPrompt } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showPrompt.mockResolvedValue('renamed.mp3');
    state.invoke.mockResolvedValue({ success: true });

    await actions.renameSelected();

    expect(explorer.renameFile).toHaveBeenCalledWith(
      '/dir/a.mp3',
      'renamed.mp3',
      '/dir/renamed.mp3'
    );
    expect(state.send).toHaveBeenCalledWith('explorer:changed', {
      removed: ['/dir/a.mp3'],
      upserted: [expect.objectContaining({ path: '/dir/renamed.mp3' })]
    });
  });

  it('does not broadcast a rename when the item is not in the list', async () => {
    const { actions, explorer, showPrompt } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showPrompt.mockResolvedValue('renamed.mp3');
    state.invoke.mockResolvedValue({ success: true });
    explorer.renameFile.mockReturnValueOnce(undefined as never);

    await actions.renameSelected();

    expect(state.send).not.toHaveBeenCalled();
  });

  it('ignores rename failures without an error message', async () => {
    const { actions, explorer, showPrompt, ui } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showPrompt.mockResolvedValue('renamed.mp3');
    state.invoke.mockResolvedValue(undefined);

    await actions.renameSelected();

    expect(explorer.renameFile).not.toHaveBeenCalled();
    expect(ui.notify).not.toHaveBeenCalled();
  });

  it('renames the selected file', async () => {
    const { actions, explorer, showPrompt } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showPrompt.mockResolvedValue('renamed.mp3');
    state.invoke.mockResolvedValue({ success: true, newPath: '/dir/renamed.mp3' });

    await actions.renameSelected();

    expect(showPrompt).toHaveBeenCalledWith(expect.stringContaining('explorer.rename'), 'a.mp3');
    expect(state.invoke).toHaveBeenCalledWith('media:renameFile', '/dir/a.mp3', 'renamed.mp3');
    expect(explorer.renameFile).toHaveBeenCalledWith(
      '/dir/a.mp3',
      'renamed.mp3',
      '/dir/renamed.mp3'
    );
    expect(explorer.loadFiles).not.toHaveBeenCalled();
    expect(state.send).toHaveBeenCalledWith('explorer:changed', {
      removed: ['/dir/a.mp3'],
      upserted: [expect.objectContaining({ path: '/dir/renamed.mp3' })]
    });
  });

  it('reports a failed rename without touching the list', async () => {
    const { actions, explorer, showPrompt, ui } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showPrompt.mockResolvedValue('renamed.mp3');
    state.invoke.mockResolvedValue({ success: false, error: 'locked' });

    await actions.renameSelected();

    expect(ui.notify).toHaveBeenCalledWith('error', 'explorer.renameError', 'locked');
    expect(explorer.renameFile).not.toHaveBeenCalled();
  });

  it('ignores missing selection and unchanged names', async () => {
    const { actions, showPrompt } = setup();

    await actions.renameSelected();
    expect(showPrompt).not.toHaveBeenCalled();

    showPrompt.mockResolvedValue('a.mp3');
    await actions.renameItem(item('a.mp3'));
    expect(state.invoke).not.toHaveBeenCalled();
  });
});

describe('paste', () => {
  it('does nothing without clipboard items or a target folder', async () => {
    const { actions, explorer, fileClipboard } = setup();
    await actions.pasteClipboard();
    expect(state.invoke).not.toHaveBeenCalled();

    fileClipboard.items = [{ path: '/x' }];
    fileClipboard.action = 'copy';
    explorer.currentPath = '';
    await actions.pasteClipboard();
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it('copies files in place without clearing the clipboard', async () => {
    const { actions, explorer, fileClipboard } = setup();
    fileClipboard.items = [{ path: '/x/a' }, { path: '/x/b' }];
    fileClipboard.action = 'copy';
    const changes = [
      { from: '/x/a', to: '/dir/a', item: { path: '/dir/a', name: 'a' } },
      { from: '/x/b', to: '/dir/b', item: { path: '/dir/b', name: 'b' } }
    ];
    state.invoke.mockResolvedValue(changes);

    await actions.pasteClipboard();

    expect(state.invoke).toHaveBeenCalledWith('fs:copy', ['/x/a', '/x/b'], '/dir');
    expect(fileClipboard.clear).not.toHaveBeenCalled();
    expect(explorer.applyTransfer).toHaveBeenCalledWith(changes, 'copy');
    expect(explorer.loadFiles).not.toHaveBeenCalled();
    expect(state.send).toHaveBeenCalledWith('explorer:changed', {
      removed: [],
      upserted: [changes[0].item, changes[1].item]
    });
  });

  it('moves files and clears the clipboard', async () => {
    const { actions, explorer, fileClipboard } = setup();
    fileClipboard.items = [{ path: '/x/a' }];
    fileClipboard.action = 'cut';
    const changes = [{ from: '/x/a', to: '/dir/a', item: { path: '/dir/a', name: 'a' } }];
    state.invoke.mockResolvedValue(changes);

    await actions.pasteClipboard();

    expect(state.invoke).toHaveBeenCalledWith('fs:move', ['/x/a'], '/dir');
    expect(fileClipboard.clear).toHaveBeenCalled();
    expect(explorer.applyTransfer).toHaveBeenCalledWith(changes, 'move');
    expect(state.send).toHaveBeenCalledWith('explorer:changed', {
      removed: ['/x/a'],
      upserted: [changes[0].item]
    });
  });

  it('falls back to reloading when the bridge returns no transfer result', async () => {
    const { actions, explorer, fileClipboard } = setup();
    fileClipboard.items = [{ path: '/x/a' }];
    fileClipboard.action = 'copy';

    await actions.pasteClipboard();

    expect(explorer.loadFiles).toHaveBeenCalledWith('/dir');
    expect(state.send).toHaveBeenCalledWith('explorer:refreshAll');
  });
});

describe('keyboard shortcuts', () => {
  it('ignores inputs and textareas', () => {
    const { actions, explorer } = setup();
    actions.onKeydown(key('Escape', { target: { tagName: 'INPUT' } }));
    actions.onKeydown(key('Escape', { target: { tagName: 'TEXTAREA' } }));
    expect(explorer.clearSelection).not.toHaveBeenCalled();
  });

  it('clears selection on Escape', () => {
    const { actions, explorer } = setup();
    actions.onKeydown(key('Escape'));
    expect(explorer.clearSelection).toHaveBeenCalled();
  });

  it('deletes on Delete', async () => {
    const { actions, explorer, showConfirm } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showConfirm.mockResolvedValue(true);

    actions.onKeydown(key('Delete'));
    await vi.waitFor(() => expect(state.invoke).toHaveBeenCalled());
  });

  it('renames on F2', async () => {
    const { actions, explorer, showPrompt } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showPrompt.mockResolvedValue('b.mp3');
    const event = key('F2');

    actions.onKeydown(event);
    await vi.waitFor(() => expect(state.invoke).toHaveBeenCalled());

    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('opens properties with Alt+Enter', () => {
    const { actions, explorer, openProperties } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    const event = key('Enter', { altKey: true });

    actions.onKeydown(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(openProperties).toHaveBeenCalledWith(files[0]);
  });

  it('enters the selection on Enter', () => {
    const { actions, explorer, player } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');

    actions.onKeydown(key('Enter'));

    expect(player.setTrack).toHaveBeenCalled();
  });

  it('selects all with Ctrl+A', () => {
    const { actions, explorer } = setup();
    const event = key('a', { ctrlKey: true });

    actions.onKeydown(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(explorer.clearSelection).toHaveBeenCalled();
    expect([...explorer.selectedFiles]).toEqual(files.map((f) => f.path));
  });

  it('handles copy, cut and paste shortcuts', async () => {
    const { actions, explorer, fileClipboard } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');

    actions.onKeydown(key('c', { ctrlKey: true }));
    expect(fileClipboard.setClipboard).toHaveBeenCalledWith(['/dir/a.mp3'], 'copy');

    actions.onKeydown(key('x', { metaKey: true }));
    expect(fileClipboard.setClipboard).toHaveBeenLastCalledWith(['/dir/a.mp3'], 'cut');

    fileClipboard.items = [{ path: '/dir/a.mp3' }];
    fileClipboard.action = 'copy';
    actions.onKeydown(key('v', { ctrlKey: true }));
    await vi.waitFor(() => expect(state.invoke).toHaveBeenCalled());
  });

  it('opens a new window with Ctrl+Shift+N', () => {
    const { actions, openInWindow } = setup();
    const event = key('n', { ctrlKey: true, shiftKey: true });

    actions.onKeydown(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(openInWindow).toHaveBeenCalled();
  });

  it('ignores unrelated keys', () => {
    const { actions, explorer } = setup();
    actions.onKeydown(key('z'));
    expect(explorer.clearSelection).not.toHaveBeenCalled();
  });
});

describe('edge branches', () => {
  it('stops item deletion when confirmation is canceled and uses legacy fallback', async () => {
    const { actions, explorer, showConfirm, ui } = setup();
    await actions.deleteItem(item('a.mp3'));
    expect(showConfirm).toHaveBeenCalledWith(expect.stringContaining('explorer.deleteConfirm'));
    expect(explorer.removeFiles).not.toHaveBeenCalled();

    showConfirm.mockResolvedValue(true);
    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'fs:quarantine') return undefined;
      if (channel === 'fs:delete') return true;
      return { success: true };
    });
    await actions.deleteItem(item('a.mp3'));
    expect(state.invoke).toHaveBeenCalledWith('fs:delete', '/dir/a.mp3');
    expect(ui.notify).not.toHaveBeenCalled();
  });

  it('skips reload after undo when the explorer has no current folder', async () => {
    const { actions, explorer, showConfirm, ui } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showConfirm.mockResolvedValue(true);
    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'fs:quarantine') return { id: 'q1' };
      return { success: true };
    });
    await actions.deleteSelected();
    explorer.currentPath = '';
    const action = ui.notify.mock.calls[0][4] as { run: () => void };
    action.run();
    await vi.waitFor(() =>
      expect(state.invoke).toHaveBeenCalledWith('fs:quarantine:restore', 'q1')
    );
    expect(explorer.loadFiles).not.toHaveBeenCalled();
  });

  it('handles keyboard actions without a target and missing mime type', () => {
    const { actions, player, openProperties } = setup();
    actions.onKeydown(key('Enter'));
    actions.onKeydown(key('Enter', { altKey: true }));
    expect(player.setTrack).not.toHaveBeenCalled();
    expect(openProperties).not.toHaveBeenCalled();

    actions.addToQueueItem(item('a.mp3', { mimeType: undefined as never }));
    expect(state.buildMediaFile).toHaveBeenCalledWith(expect.objectContaining({ mimeType: '' }));
  });
});

describe('quarantine and undo', () => {
  it('quarantines one item and restores it through the toast action', async () => {
    const { actions, explorer, showConfirm, ui } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showConfirm.mockResolvedValue(true);
    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'fs:quarantine') return { id: 'q1' };
      return { success: true };
    });

    await actions.deleteSelected();
    expect(state.invoke).toHaveBeenCalledWith('fs:quarantine', '/dir/a.mp3');
    expect(explorer.removeFiles).toHaveBeenCalledWith(['/dir/a.mp3']);
    expect(ui.notify).toHaveBeenCalledWith(
      'info',
      'quarantine.movedOne',
      undefined,
      8000,
      expect.objectContaining({ label: 'quarantine.undo' })
    );
    const action = ui.notify.mock.calls[0][4] as { run: () => void };
    action.run();
    await vi.waitFor(() =>
      expect(state.invoke).toHaveBeenCalledWith('fs:quarantine:restore', 'q1')
    );
    await vi.waitFor(() => expect(explorer.loadFiles).toHaveBeenCalledWith('/dir'));
  });

  it('supports mixed quarantine and legacy fallback results', async () => {
    const { actions, explorer, showConfirm, ui } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    explorer.selectedFiles.add('/dir/b.jpg');
    showConfirm.mockResolvedValue(true);
    let call = 0;
    state.invoke.mockImplementation(async (channel: string, path?: unknown) => {
      if (channel === 'fs:quarantine') {
        call++;
        if (call === 1) return { id: 'q2' };
        return undefined;
      }
      if (channel === 'fs:delete') return path === '/dir/b.jpg';
      return { success: true };
    });

    await actions.deleteSelected();
    expect(explorer.removeFiles).toHaveBeenCalledWith(['/dir/a.mp3', '/dir/b.jpg']);
    expect(ui.notify.mock.calls[0][1]).toBe('quarantine.moved:{"n":2}');
  });

  it('handles quarantine failure and item deletion', async () => {
    const { actions, explorer, showConfirm, ui } = setup();
    explorer.selectedFiles.add('/dir/a.mp3');
    showConfirm.mockResolvedValue(true);
    state.invoke.mockResolvedValueOnce(null);
    await actions.deleteSelected();
    expect(explorer.removeFiles).not.toHaveBeenCalled();
    expect(ui.notify).not.toHaveBeenCalled();

    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'fs:quarantine') return { id: 'q3' };
      return null;
    });
    await actions.deleteItem(item('a.mp3'));
    expect(explorer.removeFiles).toHaveBeenCalledWith(['/dir/a.mp3']);
    expect(ui.notify).toHaveBeenCalledWith(
      'info',
      'quarantine.movedOne',
      undefined,
      8000,
      expect.any(Object)
    );
  });
});
