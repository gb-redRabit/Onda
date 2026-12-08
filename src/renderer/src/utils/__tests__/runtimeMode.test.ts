import { afterEach, describe, expect, it } from 'vitest';
import { isCoreShell, isStandaloneWindowRoute, setCoreShellMode } from '../runtimeMode';

afterEach(() => {
  setCoreShellMode(false);
  window.location.hash = '';
});

describe('runtimeMode', () => {
  it('toggles core-shell mode', () => {
    expect(isCoreShell()).toBe(false);
    setCoreShellMode(true);
    expect(isCoreShell()).toBe(true);
  });

  it('treats tool, explorer and image-viewer routes as standalone', () => {
    for (const hash of ['#/tools/clip', '#/explorer/window', '#/image-viewer/1']) {
      window.location.hash = hash;
      expect(isStandaloneWindowRoute()).toBe(true);
    }

    window.location.hash = '#/library';
    expect(isStandaloneWindowRoute()).toBe(false);
  });
});
