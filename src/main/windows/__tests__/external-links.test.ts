import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  showMessageBox: vi.fn(),
  openExternal: vi.fn(),
  loggerWarn: vi.fn()
}));

vi.mock('electron', () => ({
  dialog: { showMessageBox: state.showMessageBox },
  shell: { openExternal: state.openExternal }
}));
vi.mock('../../../shared/logger', () => ({
  logger: { warn: state.loggerWarn, info: vi.fn(), error: vi.fn() }
}));
vi.mock('../../i18n-main', () => ({
  mainMessages: () => ({
    externalLinkTitle: 'Open external link',
    externalLinkMessage: (url: string) => `Open this link?\n${url}`,
    openExecCancel: 'Cancel',
    openExecOpen: 'Open'
  })
}));

import { isTrustedExternalUrl, openExternalWithConsent, parseExternalUrl } from '../external-links';

const parent = {} as never;

beforeEach(() => {
  state.showMessageBox.mockReset();
  state.openExternal.mockReset();
  state.loggerWarn.mockReset();
  state.openExternal.mockResolvedValue(undefined);
  state.showMessageBox.mockResolvedValue({ response: 0 });
});

describe('parseExternalUrl', () => {
  it('accepts http, https and mailto URLs', () => {
    expect(parseExternalUrl('https://example.com/a')?.hostname).toBe('example.com');
    expect(parseExternalUrl('http://example.com')?.protocol).toBe('http:');
    expect(parseExternalUrl('mailto:a@b.c')?.protocol).toBe('mailto:');
  });

  it('rejects other protocols and malformed URLs', () => {
    expect(parseExternalUrl('file:///etc/passwd')).toBeNull();
    expect(parseExternalUrl('javascript:alert(1)')).toBeNull();
    expect(parseExternalUrl('not a url')).toBeNull();
  });
});

describe('isTrustedExternalUrl', () => {
  it('trusts allowlisted domains and their subdomains', () => {
    expect(isTrustedExternalUrl(new URL('https://github.com/gb-redRabit/Onda'))).toBe(true);
    expect(isTrustedExternalUrl(new URL('https://www.youtube.com/watch?v=1'))).toBe(true);
    expect(isTrustedExternalUrl(new URL('https://music.youtube.com/'))).toBe(true);
    expect(isTrustedExternalUrl(new URL('https://soundcloud.com/a'))).toBe(true);
    expect(isTrustedExternalUrl(new URL('https://discord.com/developers'))).toBe(true);
  });

  it('rejects lookalike hosts and mailto', () => {
    expect(isTrustedExternalUrl(new URL('https://evilgithub.com/'))).toBe(false);
    expect(isTrustedExternalUrl(new URL('https://github.com.evil.example/'))).toBe(false);
    expect(isTrustedExternalUrl(new URL('mailto:a@b.c'))).toBe(false);
  });
});

describe('openExternalWithConsent', () => {
  it('opens trusted URLs without asking', async () => {
    await openExternalWithConsent(parent, 'https://www.youtube.com/watch?v=1');

    expect(state.showMessageBox).not.toHaveBeenCalled();
    expect(state.openExternal).toHaveBeenCalledWith('https://www.youtube.com/watch?v=1');
  });

  it('asks before opening an unknown host and opens after confirmation', async () => {
    state.showMessageBox.mockResolvedValueOnce({ response: 1 });

    await openExternalWithConsent(parent, 'https://unknown.example/page');

    expect(state.showMessageBox).toHaveBeenCalledWith(
      parent,
      expect.objectContaining({
        type: 'warning',
        title: 'Open external link',
        detail: 'Open this link?\nhttps://unknown.example/page',
        buttons: ['Cancel', 'Open'],
        defaultId: 0,
        cancelId: 0
      })
    );
    expect(state.openExternal).toHaveBeenCalledWith('https://unknown.example/page');
  });

  it('does not open when the user cancels', async () => {
    await openExternalWithConsent(parent, 'https://unknown.example/page');

    expect(state.showMessageBox).toHaveBeenCalledTimes(1);
    expect(state.openExternal).not.toHaveBeenCalled();
  });

  it('ignores disallowed protocols and invalid URLs', async () => {
    await openExternalWithConsent(parent, 'file:///etc/passwd');
    await openExternalWithConsent(parent, 'not a url');

    expect(state.showMessageBox).not.toHaveBeenCalled();
    expect(state.openExternal).not.toHaveBeenCalled();
  });

  it('asks for mailto links', async () => {
    await openExternalWithConsent(parent, 'mailto:someone@example.com');

    expect(state.showMessageBox).toHaveBeenCalledTimes(1);
    expect(state.openExternal).not.toHaveBeenCalled();
  });

  it('drops concurrent prompts while one is open', async () => {
    let resolvePrompt: (value: { response: number }) => void = () => {};
    state.showMessageBox.mockImplementationOnce(
      () =>
        new Promise<{ response: number }>((resolve) => {
          resolvePrompt = resolve;
        })
    );

    const first = openExternalWithConsent(parent, 'https://one.example');
    const second = openExternalWithConsent(parent, 'https://two.example');
    await second;
    expect(state.showMessageBox).toHaveBeenCalledTimes(1);

    resolvePrompt({ response: 0 });
    await first;
    expect(state.openExternal).not.toHaveBeenCalled();
  });

  it('logs openExternal failures and tolerates dialog failures', async () => {
    state.openExternal.mockRejectedValueOnce(new Error('no browser'));
    await openExternalWithConsent(parent, 'https://github.com/gb-redRabit/Onda');
    expect(state.loggerWarn).toHaveBeenCalledWith(
      'window',
      expect.stringContaining('failed to open external URL'),
      expect.any(Error)
    );

    state.showMessageBox.mockRejectedValueOnce(new Error('no dialog'));
    await expect(
      openExternalWithConsent(parent, 'https://unknown.example')
    ).resolves.toBeUndefined();
    expect(state.loggerWarn).toHaveBeenCalledWith(
      'window',
      'failed to confirm external URL',
      expect.any(Error)
    );
  });
});
