'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getMoreGames } from '@/app/actions';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { GameCard } from '@/components/games/game-card';
import { gamePath } from '@/lib/game-ref';
import {
  appendGamesPage,
  gamesBrowserPageUrl,
  gamesBrowserServerKey,
  isStaleGamesRequest,
  type GamesBrowserState,
} from '@/lib/games-browser-state';
import type { GameIndexEntry } from '@/lib/game-index';

interface GamesBrowserProps {
  initialItems: GameIndexEntry[];
  initialPage: number;
  initialHasNext: boolean;
  initialTotal: number;
  q: string;
  platform: string;
  sort: string;
}

/**
 * Games grid with a manual "Load more" button. Pages are appended in local
 * state when the user asks for them; filter changes arrive as new server
 * props and reset the list to the first page.
 */
export function GamesBrowser({
  initialItems,
  initialPage,
  initialHasNext,
  initialTotal,
  q,
  platform,
  sort,
}: GamesBrowserProps) {
  const { toast } = useToast();

  const [pageState, setPageState] = useState<GamesBrowserState>({
    items: initialItems,
    page: initialPage,
    hasNext: initialHasNext,
    total: initialTotal,
  });
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Re-sync when a server navigation lands (filter change, back/forward).
  const serverKey = gamesBrowserServerKey({
    q,
    platform,
    sort,
    page: initialPage,
  });
  const [syncedKey, setSyncedKey] = useState(serverKey);
  if (syncedKey !== serverKey) {
    setSyncedKey(serverKey);
    setPageState({
      items: initialItems,
      page: initialPage,
      hasNext: initialHasNext,
      total: initialTotal,
    });
    setIsLoadingMore(false);
  }

  // Lets an in-flight request know whether its filters are still the active
  // ones before appending anything.
  const activeKeyRef = useRef(serverKey);
  useEffect(() => {
    activeKeyRef.current = serverKey;
  }, [serverKey]);

  async function handleLoadMore() {
    if (isLoadingMore || !pageState.hasNext) return;

    const requestKey = serverKey;
    const nextPage = pageState.page + 1;
    setIsLoadingMore(true);
    try {
      const result = await getMoreGames({ q, platform, sort, page: nextPage });
      if (isStaleGamesRequest(requestKey, activeKeyRef.current)) return;

      setPageState((prev) => appendGamesPage(prev, result));
      window.history.replaceState(
        window.history.state,
        '',
        gamesBrowserPageUrl({
          pathname: window.location.pathname,
          search: window.location.search,
          page: result.page,
        }),
      );
    } catch {
      if (isStaleGamesRequest(requestKey, activeKeyRef.current)) return;
      toast({
        title: 'Could not load more games',
        description:
          'The next page failed to arrive. Check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      if (!isStaleGamesRequest(requestKey, activeKeyRef.current)) {
        setIsLoadingMore(false);
      }
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {pageState.items.map((game) => (
          <GameCard key={gamePath(game.ref)} game={game} />
        ))}
      </div>

      <div className="mt-10 flex flex-col items-center gap-3" aria-live="polite">
        {pageState.hasNext && (
          <Button
            variant="outline"
            size="lg"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            aria-busy={isLoadingMore}
          >
            {isLoadingMore && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            )}
            {isLoadingMore ? 'Loading...' : 'Load more games'}
          </Button>
        )}
        <p className="text-sm text-muted-foreground">
          Showing{' '}
          <span className="tabular font-semibold text-foreground">
            {pageState.items.length.toLocaleString('en-US')}
          </span>{' '}
          of{' '}
          <span className="tabular font-semibold text-foreground">
            {pageState.total.toLocaleString('en-US')}
          </span>{' '}
          games
          {pageState.hasNext ? null : " — you've reached the end."}
        </p>
      </div>
    </>
  );
}
