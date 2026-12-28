import { describe, expect, it } from 'vitest';
import { normalizeTags, normalizeTagValue } from '../tagNormalize';
import type { AudioTagField } from '../types/tools';

const row = (overrides: Partial<Record<AudioTagField, string>> = {}) => ({
  title: '  Song  ',
  artist: ' Artist ',
  album: 'Album',
  albumArtist: '',
  genre: ' Rock  Pop ',
  year: '2020',
  track: ' 1 ',
  disc: '',
  ...overrides
});

describe('tag normalization', () => {
  it('trims values, collapses spaces and lowercases genres', () => {
    expect(normalizeTagValue('title', '  A   B  ')).toBe('A B');
    expect(normalizeTagValue('genre', '  Rock  Pop ')).toBe('rock pop');
    expect(normalizeTagValue('artist', ' Band ')).toBe('Band');
  });

  it('returns changed fields and preserves normalized values', () => {
    const input = row();
    const result = normalizeTags(input);
    expect(result.tags.title).toBe('Song');
    expect(result.tags.artist).toBe('Artist');
    expect(result.tags.genre).toBe('rock pop');
    expect(result.tags.track).toBe('1');
    expect(result.changed).toEqual(['title', 'artist', 'genre', 'track']);
  });

  it('fills missing fields with empty strings', () => {
    const partial = { ...row() } as unknown as Record<string, string>;
    delete partial.disc;
    const result = normalizeTags(partial as never);
    expect(result.tags.disc).toBe('');
  });

  it('reports no changes for already normalized tags', () => {
    const clean = row({
      title: 'Song',
      artist: 'Artist',
      genre: 'rock pop',
      track: '1'
    });
    const result = normalizeTags(clean);
    expect(result.changed).toEqual([]);
    expect(result.tags).toEqual(clean);
  });
});
