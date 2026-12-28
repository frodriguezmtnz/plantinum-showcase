import Image from 'next/image';
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import { gamePath } from '@/lib/game-pages';
import type { GameIndexEntry } from '@/lib/game-index';

export function GameCard({ game }: { game: GameIndexEntry }) {
  return (
    <Link
      href={gamePath(game.ref)}
      className="group block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      aria-label={`View ${game.name} platinums`}
    >
      <article className="panel-solid flex h-full flex-col overflow-hidden rounded-2xl transition-shadow duration-300 group-hover:shadow-glow">
        <div className="relative aspect-video w-full overflow-hidden bg-secondary/60">
          {game.igdbCoverUrl ? (
            <>
              {game.igdbBackdropUrl ? (
                <Image
                  src={game.igdbBackdropUrl}
                  alt=""
                  aria-hidden
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="pointer-events-none object-cover opacity-45 blur-[2px] transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/20 via-secondary/70 to-background/80"
                  aria-hidden
                />
              )}
              <div className="absolute inset-0 flex items-center justify-center p-3">
                <Image
                  src={game.igdbCoverUrl}
                  alt={`Cover art for ${game.name}`}
                  width={264}
                  height={374}
                  unoptimized
                  className="h-full w-auto rounded-md object-contain shadow-lg ring-1 ring-border/50 transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>
            </>
          ) : game.cover ? (
            <Image
              src={game.cover.imageUrl}
              alt={`Platinum screenshot for ${game.name}`}
              width={game.cover.width}
              height={game.cover.height}
              unoptimized
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div
              className="flex h-full w-full items-center justify-center bg-gradient-to-br from-secondary/80 to-secondary/40"
              aria-hidden
            >
              <Trophy className="h-10 w-10 text-muted-foreground/70" />
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col p-4">
          <h2 className="line-clamp-2 font-headline text-lg font-bold tracking-tight text-balance">
            {game.name}
          </h2>

          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Platforms">
            {game.platforms.map(({ platform }) => (
              <li
                key={platform}
                className="rounded-full border border-border/70 bg-background/40 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"
              >
                {platform}
              </li>
            ))}
          </ul>

          <div className="mt-auto pt-4">
            <dl className="grid grid-cols-3 gap-2 border-t border-border/60 pt-4 text-center">
              <div>
                <dt className="flex min-h-[1.75rem] items-end justify-center text-[10px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground">
                  Platinums
                </dt>
                <dd className="tabular mt-1 text-sm font-bold">
                  {game.plateCount.toLocaleString('en-US')}
                </dd>
              </div>
              <div>
                <dt className="flex min-h-[1.75rem] items-end justify-center text-[10px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground">
                  Trophy hunters
                </dt>
                <dd className="tabular mt-1 text-sm font-bold">
                  {game.hunterCount.toLocaleString('en-US')}
                </dd>
              </div>
              <div>
                <dt className="flex min-h-[1.75rem] items-end justify-center text-[10px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground">
                  Votes
                </dt>
                <dd className="tabular mt-1 text-sm font-bold text-live">
                  {game.totalVotes.toLocaleString('en-US')}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </article>
    </Link>
  );
}
