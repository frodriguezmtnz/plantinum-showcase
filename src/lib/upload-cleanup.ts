import { prisma } from '@/lib/prisma';
import { deleteImage } from '@/lib/b2';

interface PlatinumCounter {
  platinum: {
    count(args: { where: { hash: string } }): Promise<number>;
  };
}

/**
 * Removes an uploaded object after a failed DB save, unless another plate
 * already references the same content-addressed bytes (images are shared by
 * hash, e.g. watermark-free uploads). Best-effort: never throws.
 */
export async function deleteUnreferencedImage(
  key: string,
  hash: string,
  db: PlatinumCounter = prisma,
  remove: (key: string) => Promise<void> = deleteImage,
): Promise<boolean> {
  try {
    const remaining = await db.platinum.count({ where: { hash } });
    if (remaining > 0) return false;
    await remove(key);
    return true;
  } catch (error) {
    console.warn('[upload] could not clean up orphaned image', key, error);
    return false;
  }
}
