import { describe, expect, it } from 'vitest';
import { buildMediaFile } from '../explorerMedia';

describe('buildMediaFile', () => {
  it('derives the extension, name and type from the path', () => {
    const file = buildMediaFile({ path: 'C:/music/Song.MP3', size: 123 });

    expect(file).toMatchObject({
      path: 'C:/music/Song.MP3',
      name: 'Song.MP3',
      extension: 'mp3',
      type: 'audio',
      size: 123,
      mimeType: ''
    });
    expect(file.id).toMatch(/^file-\d+-[a-z0-9]+$/);
  });

  it('detects video and unknown extensions', () => {
    expect(buildMediaFile({ path: 'C:/video/clip.mkv' }).type).toBe('video');
    expect(buildMediaFile({ path: 'C:/docs/readme.txt' }).type).toBe('unknown');
  });

  it('prefers explicit fields and normalizes a dotted extension', () => {
    const file = buildMediaFile({
      path: 'C:/no-extension',
      name: '',
      extension: '.MKV',
      type: 'video',
      mimeType: 'video/x-matroska'
    });

    expect(file).toMatchObject({
      name: 'no-extension',
      extension: 'mkv',
      type: 'video',
      size: 0,
      mimeType: 'video/x-matroska'
    });
  });

  it('falls back to the path when it has no extension or filename', () => {
    const file = buildMediaFile({ path: 'C:/folder/' });

    expect(file).toMatchObject({
      name: 'C:/folder/',
      extension: '',
      type: 'unknown',
      size: 0
    });
  });
});
