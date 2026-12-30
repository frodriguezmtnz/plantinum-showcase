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
  const gridRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const shouldFocusEndRef = useRef(false);

  // Re-sync when a server navigation lands (filter change, back/forward).
  const filterKey = `${q}|${platform}|${sort}`;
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

  // If a filter change resets the list while the visitor is scrolled past the
  // grid, bring the new results back into view (filters are already at the top
  // in the common case, so usually this is a no-op).
  const previousFilterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (previousFilterKeyRef.current === filterKey) return;
    previousFilterKeyRef.current = filterKey;
    const grid = gridRef.current;
    if (!grid || grid.getBoundingClientRect().top >= 0) return;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    grid.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [filterKey]);

  // When the last page lands the Load more button unmounts while focused;
  // move focus to the end-of-list status so keyboard users do not lose it.
  useEffect(() => {
    if (pageState.hasNext || !shouldFocusEndRef.current) return;
    shouldFocusEndRef.current = false;
    statusRef.current?.focus({ preventScroll: true });
  }, [pageState.hasNext]);

  async function handleLoadMore() {
    if (isLoadingMore || !pageState.hasNext) return;

    const requestKey = serverKey;
    const nextPage = pageState.page + 1;
    setIsLoadingMore(true);
    try {
      const result = await getMoreGames({ q, platform, sort, page: nextPage });
      if (isStaleGamesRequest(requestKey, activeKeyRef.current)) return;

      if (!result.hasNext) shouldFocusEndRef.current = true;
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
      <div
        ref={gridRef}
        className="grid scroll-mt-24 grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
      >
        {pageState.items.map((game) => (
          <GameCard key={gamePath(game.ref)} game={game} />
        ))}
      </div>

      <div className="mt-10 flex flex-col items-center gap-3">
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
        <p
          ref={statusRef}
          role="status"
          aria-live="polite"
          tabIndex={-1}
          className="text-sm text-muted-foreground focus:outline-none"
        >
          Showing{' '}
          <span className="tabular font-semibold text-foreground">
            {pageState.items.length.toLocaleString('en-US')}
          </span>{' '}
          of{' '}
          <span className="tabular font-semibold text-foreground">
            {pageState.total.toLocaleString('en-US')}
          </span>{' '}
          {pageState.total === 1 ? 'game' : 'games'}
          {pageState.hasNext ? null : " — you've reached the end."}
        </p>
      </div>
    </>
  );
}
