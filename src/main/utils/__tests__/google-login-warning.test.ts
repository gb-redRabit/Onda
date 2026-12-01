import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  showMessageBoxSync: vi.fn(),
  messages: {
    googleLoginTitle: 'Google sign-in',
    googleLoginMessage: 'Passkeys will not work',
    googleLoginDetail: 'Use a password',
    googleLoginContinue: 'Continue with password',
    googleLoginCancel: 'Cancel'
  }
}));

vi.mock('electron', () => ({ dialog: { showMessageBoxSync: h.showMessageBoxSync } }));
vi.mock('../../i18n-main', () => ({ mainMessages: () => h.messages }));

const { confirmEmbeddedGoogleLogin } = await import('../google-login-warning');

beforeEach(() => {
  h.showMessageBoxSync.mockReset();
  h.showMessageBoxSync.mockReturnValue(0);
});

describe('confirmEmbeddedGoogleLogin', () => {
  it('offers password login and cancellation', () => {
    expect(confirmEmbeddedGoogleLogin()).toBe(true);

    expect(h.showMessageBoxSync).toHaveBeenCalledWith({
      type: 'info',
      title: 'Google sign-in',
      message: 'Passkeys will not work',
      detail: 'Use a password',
      buttons: ['Continue with password', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });
  });

  it('returns false when the user cancels or picks another response', () => {
    h.showMessageBoxSync.mockReturnValueOnce(1);
    expect(confirmEmbeddedGoogleLogin()).toBe(false);

    h.showMessageBoxSync.mockReturnValueOnce(2);
    expect(confirmEmbeddedGoogleLogin()).toBe(false);
  });
});
