import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_INDEX_TAG } from '@/lib/game-index-tag';
import { revalidateGameIndex } from '@/lib/game-cache';

const revalidateTagMock = vi.hoisted(() => vi.fn());

vi.mock('next/cache', () => ({
  revalidateTag: revalidateTagMock,
}));

describe('revalidateGameIndex', () => {
  afterEach(() => {
    revalidateTagMock.mockReset();
    vi.restoreAllMocks();
  });

  it('purges the games index tag with the max stale profile', () => {
    revalidateGameIndex();
    expect(revalidateTagMock).toHaveBeenCalledWith(GAME_INDEX_TAG, 'max');
  });

  it('stays best-effort outside a Next request context', () => {
    revalidateTagMock.mockImplementation(() => {
      throw new Error('static generation store missing');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(() => revalidateGameIndex()).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });
});
