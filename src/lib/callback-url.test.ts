import { describe, expect, it } from 'vitest';
import { safeRelativeCallback } from '@/lib/callback-url';

describe('safeRelativeCallback', () => {
  it('keeps same-site relative paths', () => {
    expect(safeRelativeCallback('/explore?source=following')).toBe(
      '/explore?source=following',
    );
    expect(safeRelativeCallback('  /settings  ')).toBe('/settings');
  });

  it('rejects absolute and protocol-relative URLs', () => {
    expect(safeRelativeCallback('https://evil.test')).toBe('/');
    expect(safeRelativeCallback('//evil.test/path')).toBe('/');
    expect(safeRelativeCallback('javascript:alert(1)')).toBe('/');
  });

  it('rejects backslash and control-character variants browsers normalize off-site', () => {
    expect(safeRelativeCallback('/\\evil.test')).toBe('/');
    expect(safeRelativeCallback('/\\\\evil.test')).toBe('/');
    expect(safeRelativeCallback('/\n/evil.test')).toBe('/');
    expect(safeRelativeCallback('/\t/evil.test')).toBe('/');
    expect(safeRelativeCallback('/\r\n/evil.test')).toBe('/');
    expect(safeRelativeCallback('/\u0000evil.test')).toBe('/');
  });

  it('keeps relative paths with query strings, hashes and unicode', () => {
    expect(safeRelativeCallback('/u/foo_bar-1?tab=stats#top')).toBe(
      '/u/foo_bar-1?tab=stats#top',
    );
    expect(safeRelativeCallback('/explore?q=a%C3%B1o')).toBe('/explore?q=a%C3%B1o');
  });

  it('falls back for empty values or a custom fallback', () => {
    expect(safeRelativeCallback(undefined)).toBe('/');
    expect(safeRelativeCallback(null)).toBe('/');
    expect(safeRelativeCallback('', '/login')).toBe('/login');
  });
});
