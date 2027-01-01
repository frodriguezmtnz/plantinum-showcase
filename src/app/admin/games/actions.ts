'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { getModeratorAccess } from '@/lib/roles';
import {
  autoLinkUnlinkedGameGroup,
  linkGameGroupToIgdb,
  type LinkGroupResult,
} from '@/lib/igdb-unlinked';

export type LinkGameGroupActionResult =
  | { success: true; linkedPlates: number }
  | { success: false; error: string };

async function requireModerator(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: 'You need to sign in.' };

  const access = await getModeratorAccess(userId);
  if (!access.isModerator) {
    return { ok: false, error: "You don't have permission to moderate." };
  }
  if (!access.twoFactorEnabled) {
    return {
      ok: false,
      error: 'Enable two-factor authentication in Settings before moderating.',
    };
  }
  if (!(await checkRateLimit(`link-games:${userId}`, 30, 60_000)).ok) {
    return { ok: false, error: 'Slow down a moment and try again.' };
  }
  return { ok: true };
}

function toActionResult(result: LinkGroupResult): LinkGameGroupActionResult {
  if (!result.ok) {
    return { success: false, error: result.error ?? 'Could not link the game.' };
  }
  revalidatePath('/admin/games');
  return { success: true, linkedPlates: result.linkedPlates };
}

/** One-click exact IGDB match for an orphan unlinked title. */
export async function autoLinkGameGroupAction(
  gameName: string,
): Promise<LinkGameGroupActionResult> {
  if (typeof gameName !== 'string' || gameName.trim().length === 0) {
    return { success: false, error: 'A game title is required.' };
  }
  const authResult = await requireModerator();
  if (!authResult.ok) return { success: false, error: authResult.error };

  return toActionResult(await autoLinkUnlinkedGameGroup(gameName.slice(0, 200)));
}

/** Link an orphan title to an IGDB game picked manually by a moderator. */
export async function linkGameGroupToIgdbAction(
  gameName: string,
  igdbId: number,
): Promise<LinkGameGroupActionResult> {
  if (typeof gameName !== 'string' || gameName.trim().length === 0) {
    return { success: false, error: 'A game title is required.' };
  }
  if (typeof igdbId !== 'number' || !Number.isInteger(igdbId) || igdbId <= 0) {
    return { success: false, error: 'Pick an IGDB game first.' };
  }
  const authResult = await requireModerator();
  if (!authResult.ok) return { success: false, error: authResult.error };

  return toActionResult(
    await linkGameGroupToIgdb(gameName.slice(0, 200), igdbId),
  );
}
