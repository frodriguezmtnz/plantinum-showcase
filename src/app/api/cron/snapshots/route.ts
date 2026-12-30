import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ensureSnapshots } from '@/lib/history';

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
 * Daily Vercel Cron (see `vercel.json`). Freezes every closed month that still
 * lacks a `MonthlyResult` snapshot, so the Hall of Fame archive and the yearly
 * recaps stay complete even if nobody votes on the first day of the month.
 * Idempotent: safe to call as often as Vercel wants.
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
    const created = await ensureSnapshots();
    return NextResponse.json({ ok: true, created }, { headers: NO_STORE });
  } catch (error) {
    console.error('[cron/snapshots] failed to freeze closed months', error);
    return NextResponse.json(
      { ok: false, error: 'Snapshot failed' },
      { status: 500, headers: NO_STORE },
    );
  }
}
