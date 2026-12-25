import { describe, expect, it, vi } from 'vitest';
import { deleteUnreferencedImage } from '@/lib/upload-cleanup';

describe('deleteUnreferencedImage', () => {
  it('deletes the object when no plate references the hash', async () => {
    const count = vi.fn().mockResolvedValue(0);
    const remove = vi.fn().mockResolvedValue(undefined);

    await expect(
      deleteUnreferencedImage(
        'platinums/abc.avif',
        'abc',
        { platinum: { count } },
        remove,
      ),
    ).resolves.toBe(true);
    expect(count).toHaveBeenCalledWith({ where: { hash: 'abc' } });
    expect(remove).toHaveBeenCalledWith('platinums/abc.avif');
  });

  it('keeps the object when another plate still references it', async () => {
    const count = vi.fn().mockResolvedValue(2);
    const remove = vi.fn().mockResolvedValue(undefined);

    await expect(
      deleteUnreferencedImage(
        'platinums/abc.avif',
        'abc',
        { platinum: { count } },
        remove,
      ),
    ).resolves.toBe(false);
    expect(remove).not.toHaveBeenCalled();
  });

  it('never throws when the lookup or storage delete fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const remove = vi.fn().mockResolvedValue(undefined);

    await expect(
      deleteUnreferencedImage(
        'platinums/abc.avif',
        'abc',
        { platinum: { count: vi.fn().mockRejectedValue(new Error('db down')) } },
        remove,
      ),
    ).resolves.toBe(false);

    const count = vi.fn().mockResolvedValue(0);
    await expect(
      deleteUnreferencedImage(
        'platinums/abc.avif',
        'abc',
        { platinum: { count } },
        vi.fn().mockRejectedValue(new Error('storage down')),
      ),
    ).resolves.toBe(false);

    warn.mockRestore();
  });
});
