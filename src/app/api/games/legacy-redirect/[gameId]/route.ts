import { NextResponse } from 'next/server';
import { parseGameId } from '@/lib/game-ref';
import { resolveRawgGameRedirect } from '@/lib/game-redirect';

export const dynamic = 'force-dynamic';

/**
 * Internal lookup used by the proxy: does this legacy numeric RAWG game URL
 * need a permanent redirect to an IGDB slug? Always answers JSON; a null slug
 * means the normal `/games/[game]` page should render.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ gameId: string }> },
) {
  const { gameId: raw } = await params;
  const gameId = parseGameId(raw);
  if (gameId === null) {
    return NextResponse.json(
      { slug: null },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const game = await resolveRawgGameRedirect(gameId);
  return NextResponse.json(
    { slug: game?.slug ?? null },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
