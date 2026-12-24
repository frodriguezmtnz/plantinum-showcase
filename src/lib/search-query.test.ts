import { describe, expect, it } from 'vitest';
import {
  MAX_GALLERY_SEARCH_LENGTH,
  sanitizeSearchQuery,
} from '@/lib/search-query';

describe('sanitizeSearchQuery', () => {
  it('trims a normal string', () => {
    expect(sanitizeSearchQuery('  god of war  ')).toBe('god of war');
  });

  it('clamps overly long input', () => {
    const long = 'a'.repeat(MAX_GALLERY_SEARCH_LENGTH + 50);
    expect(sanitizeSearchQuery(long)).toHaveLength(MAX_GALLERY_SEARCH_LENGTH);
  });

  it('ignores non-string values', () => {
    expect(sanitizeSearchQuery(undefined)).toBe('');
    expect(sanitizeSearchQuery(null)).toBe('');
    expect(sanitizeSearchQuery(123)).toBe('');
    expect(sanitizeSearchQuery({ q: 'x' })).toBe('');
    expect(sanitizeSearchQuery(['x'])).toBe('');
  });
});
