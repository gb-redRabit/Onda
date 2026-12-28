import type { AudioTagField } from './types/tools';

export const NORMALIZABLE_TAG_FIELDS: AudioTagField[] = [
  'title',
  'artist',
  'album',
  'albumArtist',
  'genre',
  'year',
  'track',
  'disc'
];

export function normalizeTagValue(field: AudioTagField, value: string): string {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  return field === 'genre' ? cleaned.toLowerCase() : cleaned;
}

export function normalizeTags(tags: Record<AudioTagField, string>): {
  tags: Record<AudioTagField, string>;
  changed: AudioTagField[];
} {
  const next = { ...tags };
  const changed: AudioTagField[] = [];
  for (const field of NORMALIZABLE_TAG_FIELDS) {
    const normalized = normalizeTagValue(field, next[field] ?? '');
    if (normalized !== next[field]) {
      next[field] = normalized;
      changed.push(field);
    }
  }
  return { tags: next, changed };
}
