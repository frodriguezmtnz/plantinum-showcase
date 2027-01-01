import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_INDEX_TAG } from '@/lib/game-index-tag';
import { revalidateGameIndex } from '@/lib/game-cache';

const updateTagMock = vi.hoisted(() => vi.fn());
const revalidateTagMock = vi.hoisted(() => vi.fn());

vi.mock('next/cache', () => ({
  updateTag: updateTagMock,
  revalidateTag: revalidateTagMock,
}));

describe('revalidateGameIndex', () => {
  afterEach(() => {
    updateTagMock.mockReset();
    revalidateTagMock.mockReset();
    vi.restoreAllMocks();
  });

  it('expires the games index tag immediately inside a Server Action', () => {
    revalidateGameIndex();
    expect(updateTagMock).toHaveBeenCalledWith(GAME_INDEX_TAG);
    expect(revalidateTagMock).not.toHaveBeenCalled();
  });

  it('falls back to the max stale profile outside Server Actions', () => {
    updateTagMock.mockImplementation(() => {
      throw new Error('updateTag can only be called from within a Server Action.');
    });

    revalidateGameIndex();
    expect(revalidateTagMock).toHaveBeenCalledWith(GAME_INDEX_TAG, 'max');
  });

  it('stays best-effort outside a Next request context', () => {
    updateTagMock.mockImplementation(() => {
      throw new Error('static generation store missing');
    });
    revalidateTagMock.mockImplementation(() => {
      throw new Error('static generation store missing');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(() => revalidateGameIndex()).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });
});
