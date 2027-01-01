import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { linkPendingUnlinkedGames } from '@/lib/igdb-unlinked';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function matchesSecret(provided: string | null, secret: string): boolean {
  if (!provided) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(provided);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/**
 * Daily Vercel Cron (see `vercel.json`). Retries the exact IGDB match for
 * published games that are still unlinked (IGDB was down at upload, the title
 * was added to IGDB later, etc.) so `/games` picks them up without a manual
 * `pnpm backfill:igdb` run. Bounded and idempotent.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'CRON_SECRET is not configured' },
      { status: 503, headers: NO_STORE },
    );
  }
  if (!matchesSecret(request.headers.get('authorization'), secret)) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: NO_STORE },
    );
  }

  try {
    const summary = await linkPendingUnlinkedGames();
    return NextResponse.json({ ok: true, ...summary }, { headers: NO_STORE });
  } catch (error) {
    console.error('[cron/link-games] failed to link unlinked games', error);
    return NextResponse.json(
      { ok: false, error: 'Link retry failed' },
      { status: 500, headers: NO_STORE },
    );
  }
}
