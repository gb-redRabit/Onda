import { describe, expect, it } from 'vitest';
import { COVER_SIZE_BUCKETS, DEFAULT_COVER_SIZE, normaliseCoverSize } from '../constants';

describe('normaliseCoverSize', () => {
  it('rounds a request up to the next shared bucket', () => {
    expect(normaliseCoverSize(1)).toBe(64);
    expect(normaliseCoverSize(64)).toBe(64);
    expect(normaliseCoverSize(150)).toBe(160);
    expect(normaliseCoverSize(200)).toBe(256);
    expect(normaliseCoverSize(300)).toBe(320);
    expect(normaliseCoverSize(330)).toBe(384);
    expect(normaliseCoverSize(440)).toBe(448);
    expect(normaliseCoverSize(500)).toBe(500);
  });

  it('falls back to the default for missing or unusable values', () => {
    expect(normaliseCoverSize()).toBe(DEFAULT_COVER_SIZE);
    expect(normaliseCoverSize(0)).toBe(DEFAULT_COVER_SIZE);
    expect(normaliseCoverSize(-10)).toBe(DEFAULT_COVER_SIZE);
    expect(normaliseCoverSize(Number.NaN)).toBe(DEFAULT_COVER_SIZE);
    expect(normaliseCoverSize(10_000)).toBe(DEFAULT_COVER_SIZE);
  });

  it('keeps buckets sorted so the mapping stays deterministic', () => {
    const sorted = [...COVER_SIZE_BUCKETS].sort((a, b) => a - b);
    expect([...COVER_SIZE_BUCKETS]).toEqual(sorted);
    expect(COVER_SIZE_BUCKETS).toContain(DEFAULT_COVER_SIZE);
  });
});
