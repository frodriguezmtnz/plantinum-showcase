import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Gamepad2, SearchX } from 'lucide-react';
import {
  buildGameIndexJsonLd,
  getGameIndex,
  gamesIndexHref,
  parseGameIndexParams,
} from '@/lib/game-index';
import { gamePath } from '@/lib/game-pages';
import { canonicalUrl } from '@/lib/seo';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/shared/empty-state';
import { JsonLd } from '@/components/shared/json-ld';
import { GameCard } from '@/components/games/game-card';
import { GamesFilters } from '@/components/games/games-filters';

type SearchParams = Promise<{
  q?: string | string[];
  platform?: string | string[];
  sort?: string | string[];
  page?: string | string[];
}>;

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

async function loadParams(searchParams: SearchParams) {
  const raw = await searchParams;
  const params = parseGameIndexParams({
    q: first(raw.q),
    platform: first(raw.platform),
    sort: first(raw.sort),
    page: first(raw.page),
  });
  const result = await getGameIndex(params);
  return { params, result };
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { params } = await loadParams(searchParams);
  const title = params.q
    ? `Games matching “${params.q}” | Platinum Showcase`
    : 'Browse Games | Platinum Showcase';
  const description =
    'Browse every game with platinum screenshots shared by trophy hunters. Search by title, filter by PlayStation platform and see which games the community loves most.';

  return {
    title,
    description,
    alternates: { canonical: '/games' },
    // Filtered result pages are thin for crawlers; keep them out of the index.
    robots: params.q ? { index: false, follow: true } : undefined,
  };
}

export default async function GamesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { params, result } = await loadParams(searchParams);
  const hasFilters = params.q !== '' || params.platform !== 'all';

  const jsonLd = buildGameIndexJsonLd({
    pageUrl: canonicalUrl('/games'),
    entries: result.items,
    gameUrl: (ref) => canonicalUrl(gamePath(ref)),
  });

  return (
    <section className="container py-8 md:py-12">
      <JsonLd data={jsonLd} />

      <div className="mb-8 text-center">
        <p className="field-mark">Games</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight font-headline text-balance md:text-5xl">
          Browse games
        </h1>
        <p className="mx-auto mt-3 max-w-3xl text-lg text-muted-foreground">
          Every game with platinum screenshots from the community. Search by
          title, filter by platform and jump into the board for each game.
        </p>
      </div>

      <GamesFilters
        q={params.q}
        platform={params.platform}
        sort={params.sort}
      />

      {result.total === 0 ? (
        hasFilters ? (
          <EmptyState
            icon={SearchX}
            title="No games match your search"
            description="Try a different title, clear the platform filter, or explore the full gallery of platinums."
            actionLabel="Clear filters"
            actionHref="/games"
          />
        ) : (
          <EmptyState
            icon={Gamepad2}
            title="No games yet"
            description="Games appear here as soon as trophy hunters share platinums linked to them. Explore the gallery or upload your own."
            actionLabel="Explore platinums"
            actionHref="/explore"
          />
        )
      ) : (
        <>
          <p className="mb-6 text-sm text-muted-foreground" aria-live="polite">
            <span className="tabular font-semibold text-foreground">
              {result.total.toLocaleString('en-US')}
            </span>{' '}
            game{result.total === 1 ? '' : 's'}
            {params.q ? (
              <>
                {' '}
                matching{' '}
                <span className="font-semibold text-foreground">
                  “{params.q}”
                </span>
              </>
            ) : null}
          </p>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {result.items.map((game) => (
              <GameCard key={gamePath(game.ref)} game={game} />
            ))}
          </div>

          {result.totalPages > 1 && (
            <nav
              aria-label="Games pagination"
              className="mt-10 flex items-center justify-center gap-3"
            >
              {result.hasPrevious ? (
                <Button asChild variant="outline">
                  <Link
                    href={gamesIndexHref({
                      q: params.q,
                      platform: params.platform,
                      sort: params.sort,
                      page: result.page - 1,
                    })}
                    rel="prev"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Previous
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" disabled>
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                  Previous
                </Button>
              )}

              <span className="text-sm text-muted-foreground">
                Page{' '}
                <span className="tabular font-semibold text-foreground">
                  {result.page}
                </span>{' '}
                of{' '}
                <span className="tabular font-semibold text-foreground">
                  {result.totalPages}
                </span>
              </span>

              {result.hasNext ? (
                <Button asChild variant="outline">
                  <Link
                    href={gamesIndexHref({
                      q: params.q,
                      platform: params.platform,
                      sort: params.sort,
                      page: result.page + 1,
                    })}
                    rel="next"
                  >
                    Next
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" disabled>
                  Next
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              )}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
