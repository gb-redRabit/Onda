import { describe, expect, it, vi } from 'vitest';
import { SizedMap } from '../sized-map';

describe('SizedMap', () => {
  it('tracks inserted, replaced, deleted and cleared bytes', () => {
    const map = new SizedMap<string, string>((value) => value.length);

    map.set('a', 'xx');
    map.set('b', 'yyyy');
    expect(map.totalBytes).toBe(6);

    map.set('a', 'xxxxx');
    expect(map.totalBytes).toBe(9);

    expect(map.delete('missing')).toBe(false);
    expect(map.delete('b')).toBe(true);
    expect(map.totalBytes).toBe(5);

    map.clear();
    expect(map.size).toBe(0);
    expect(map.totalBytes).toBe(0);
  });

  it('avoids rescanning every value during eviction', () => {
    const sizeOf = vi.fn((value: string) => value.length);
    const map = new SizedMap<string, string>(sizeOf);
    map.set('a', 'xxxxx');
    map.set('b', 'xxxxx');
    map.set('c', 'xxxxx');
    sizeOf.mockClear();

    // `evictCache` używa totalBytes, więc usuwa tylko a/b (2 wywołania sizeOf),
    // zamiast sumować całą mapę (3 wywołania) + usuwać.
    expect(map.totalBytes).toBe(15);
    map.delete('a');
    map.delete('b');
    expect(sizeOf).toHaveBeenCalledTimes(2);
    expect(map.totalBytes).toBe(5);
  });
});
