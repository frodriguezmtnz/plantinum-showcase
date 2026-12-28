import { cache } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, ArrowRight, Trophy } from 'lucide-react';
import { auth } from '@/auth';
import {
  buildGamePageJsonLd,
  gamePath,
  getGamePage,
  getOtherGames,
  resolveGameSegment,
  type GameRef,
} from '@/lib/game-pages';
import { formatPeriodLabel } from '@/lib/period';
import { canonicalUrl } from '@/lib/seo';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { JsonLd } from '@/components/shared/json-ld';
import { PlatinumCard } from '@/components/shared/platinum-card';
import { ProfilePaceBars } from '@/components/profile/profile-charts';

type Props = {
  params: Promise<{ game: string }>;
};

// Metadata and the page render in the same request; cache() keeps the
// segment resolution and aggregate lookup to one pass.
const loadResolved = cache(resolveGameSegment);
const loadGamePage = cache((ref: GameRef, userId?: string) =>
  getGamePage(ref, userId),
);

const IGDB_PLATFORM_NAMES: Record<string, string> = {
  PS5: 'PlayStation 5',
  PS4: 'PlayStation 4',
  PS3: 'PlayStation 3',
};

const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Madrid',
  month: 'long',
  year: 'numeric',
});

const SIDEBAR_CARD =
  'panel-solid rounded-2xl p-6 transition-shadow duration-300 hover:shadow-glow focus-within:shadow-glow';

function formatMonthYear(value: Date): string {
  return MONTH_YEAR_FORMATTER.format(value);
}

function platesLabel(count: number): string {
  return count === 1 ? '1 platinum' : `${count.toLocaleString('en-US')} platinums`;
}

function huntersLabel(count: number): string {
  return count === 1 ? '1 trophy hunter' : `${count.toLocaleString('en-US')} trophy hunters`;
}

function votesLabel(count: number): string {
  return count === 1 ? '1 vote' : `${count.toLocaleString('en-US')} votes`;
}

function averageVotesLabel(value: number): string {
  return value.toLocaleString('en-US', {
    maximumFractionDigits: 1,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { game: raw } = await params;
  const resolved = await loadResolved(raw);
  if (resolved.kind === 'missing') {
    return {
      title: 'Game Not Found | Platinum Showcase',
      robots: { index: false, follow: false },
    };
  }
  // Redirecting in generateMetadata (before the Suspense streaming shell) makes
  // this a real 308 instead of a client-side meta refresh.
  if (resolved.kind === 'igdb' && !resolved.canonical) {
    permanentRedirect(gamePath(resolved.ref));
  }

  const session = await auth();
  const game = await loadGamePage(resolved.ref, session?.user?.id);
  if (!game) {
    return {
      title: 'Game Not Found | Platinum Showcase',
      robots: { index: false, follow: false },
    };
  }

  const description = `Platinum trophy screenshots for ${game.name} shared by trophy hunters. ${platesLabel(game.plateCount)}, ${huntersLabel(game.hunterCount)} and ${votesLabel(game.totalVotes)} from the community.`;

  return {
    title: `${game.name} platinums | Platinum Showcase`,
    description,
    alternates: { canonical: gamePath(game.ref) },
  };
}

export default async function GamePage({ params }: Props) {
  const { game: raw } = await params;
  const resolved = await loadResolved(raw);
  if (resolved.kind === 'missing') notFound();
  // Old IGDB slugs (community renames) land on the canonical URL with a 301.
  if (resolved.kind === 'igdb' && !resolved.canonical) {
    permanentRedirect(gamePath(resolved.ref));
  }

  const ref = resolved.ref;
  const session = await auth();
  const currentUserId = session?.user?.id;
  const game = await loadGamePage(ref, currentUserId);
  if (!game) notFound();

  const otherGames = await getOtherGames(ref);

  const pageUrl = canonicalUrl(gamePath(ref));
  const jsonLd = buildGamePageJsonLd({
    name: game.name,
    pageUrl,
    plates: game.topPlates.map((item) => item.platinum),
    platinumUrl: (id) => canonicalUrl(`/platinum/${id}`),
    image: game.igdb?.coverUrl ?? null,
    releaseDate: game.igdb?.firstReleaseDate ?? null,
    platforms: game.platforms.map(
      ({ platform }) => IGDB_PLATFORM_NAMES[platform] ?? platform,
    ),
  });
  const exploreHref = `/explore?q=${encodeURIComponent(game.name)}`;

  // Own-data hero: the top-voted spoiler-safe plate (or a branded fallback).
  const heroPlate = game.topPlates.find((item) => !item.platinum.isSpoiler) ?? null;
  const activeMonths = game.activity.filter((month) => month.count > 0).length;
  const recentPlatinums = game.activity.reduce(
    (sum, month) => sum + month.count,
    0,
  );

  return (
    <div className="container py-8 md:py-12">
      <JsonLd data={jsonLd} />

      <Link
        href="/games"
        className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to games
      </Link>

      <header className="panel-solid relative overflow-hidden rounded-2xl p-6 md:p-10">
        {game.igdb?.backdropUrl ? (
          <>
            <Image
              src={game.igdb.backdropUrl}
              alt=""
              aria-hidden
              fill
              priority
              unoptimized
              sizes="(max-width: 1024px) 100vw, 1024px"
              className="pointer-events-none absolute inset-0 object-cover opacity-20"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-background/90 via-background/75 to-background/60"
              aria-hidden
            />
          </>
        ) : null}
        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-center">
          <div
            className={
              game.igdb?.coverUrl
                ? 'flex flex-col gap-5 sm:flex-row sm:items-start'
                : undefined
            }
          >
            {game.igdb?.coverUrl ? (
              <Image
                src={game.igdb.coverUrl}
                alt={`Cover art for ${game.name}`}
                width={264}
                height={374}
                unoptimized
                className="h-auto w-28 shrink-0 rounded-lg border border-border/60 object-cover shadow-lg sm:w-36"
              />
            ) : null}
            <div className="min-w-0">
              <h1 className="break-words font-headline text-4xl font-bold tracking-tight text-balance md:text-5xl">
                {game.name}
              </h1>
              <p className="mt-3 max-w-2xl text-muted-foreground">
                Platinum trophy screenshots shared by trophy hunters.
              </p>

              <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {game.firstSharedAt ? (
                  <div className="flex items-center gap-1.5">
                    <dt className="font-semibold">First shared</dt>
                    <dd className="text-muted-foreground">
                      {formatMonthYear(game.firstSharedAt)}
                    </dd>
                  </div>
                ) : null}
                {game.latestSharedAt ? (
                  <div className="flex items-center gap-1.5">
                    <dt className="font-semibold">Latest activity</dt>
                    <dd className="text-muted-foreground">
                      {formatMonthYear(game.latestSharedAt)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex items-center gap-1.5">
                  <dt className="font-semibold">Avg. votes</dt>
                  <dd className="text-muted-foreground">
                    {averageVotesLabel(game.averageVotes)} per platinum
                  </dd>
                </div>
              </dl>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button asChild>
                  <Link href={currentUserId ? '/upload' : '/login?callbackUrl=/upload'}>
                    <Trophy className="h-4 w-4" aria-hidden />
                    {currentUserId ? 'Upload a platinum' : 'Sign in to upload'}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={exploreHref}>Browse all in Explore</Link>
                </Button>
              </div>

              {game.igdb ? (
                <p className="mt-4 text-[11px] text-muted-foreground">
                  Game data from{' '}
                  <a
                    href="https://www.igdb.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    IGDB.com
                  </a>
                </p>
              ) : null}
            </div>
          </div>

          {heroPlate ? (
            <Link
              href={`/platinum/${heroPlate.platinum.id}`}
              className="group block overflow-hidden rounded-xl border border-border/60 bg-background/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              aria-label={`View the top-voted platinum for ${game.name}`}
            >
              <div className="relative aspect-video w-full overflow-hidden bg-secondary/60">
                <Image
                  src={heroPlate.platinum.imageUrl}
                  alt={`Top-voted platinum screenshot for ${game.name}`}
                  width={heroPlate.platinum.width}
                  height={heroPlate.platinum.height}
                  priority
                  unoptimized
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                  Top voted
                </span>
                <span className="tabular truncate text-muted-foreground">
                  {votesLabel(heroPlate.platinum.votes)}
                  {heroPlate.user.username
                    ? ` · @${heroPlate.user.username}`
                    : ''}
                </span>
              </div>
            </Link>
          ) : (
            <div
              className="flex aspect-video w-full items-center justify-center rounded-xl bg-gradient-to-br from-secondary/80 to-secondary/40"
              aria-hidden
            >
              <Trophy className="h-12 w-12 text-muted-foreground/70" />
            </div>
          )}
        </div>
      </header>

      <section
        aria-label={`${game.name} at a glance`}
        className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4"
      >
        <div className="panel-solid rounded-2xl p-5">
          <p className="field-mark">Platinums</p>
          <p className="tabular mt-1 font-headline text-2xl font-bold leading-tight">
            {game.plateCount.toLocaleString('en-US')}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Published screenshots for this game
          </p>
        </div>
        <div className="panel-solid rounded-2xl p-5">
          <p className="field-mark">Trophy hunters</p>
          <p className="tabular mt-1 font-headline text-2xl font-bold leading-tight">
            {game.hunterCount.toLocaleString('en-US')}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Trophy hunters with a plate here
          </p>
        </div>
        <div className="panel-solid rounded-2xl p-5">
          <p className="field-mark">Total votes</p>
          <p className="tabular mt-1 font-headline text-2xl font-bold leading-tight text-live">
            {game.totalVotes.toLocaleString('en-US')}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Across every plate for this game
          </p>
        </div>
        <div className="panel-solid rounded-2xl p-5">
          <p className="field-mark">Platforms</p>
          <ul className="mt-3 space-y-2.5">
            {game.platforms.map(({ platform, count }) => {
              const percent =
                game.plateCount > 0
                  ? Math.round((count / game.plateCount) * 100)
                  : 0;
              return (
                <li key={platform} className="text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{platform}</span>
                    <span className="tabular text-xs text-muted-foreground">
                      {count} · {percent}%
                    </span>
                  </div>
                  <div
                    className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary"
                    aria-hidden
                  >
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <div className="mt-10 grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-10 lg:order-1">
          <section
            aria-labelledby="activity-heading"
            className="panel-solid rounded-2xl p-6"
          >
            <h2
              id="activity-heading"
              className="font-headline text-2xl font-bold tracking-tight"
            >
              Community activity
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Platinums earned per month for {game.name} over the last 12 months.
            </p>
            <div className="mt-4">
              <ProfilePaceBars months={game.activity} />
              <table className="sr-only">
                <caption>Platinum activity by month for {game.name}</caption>
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Platinums</th>
                  </tr>
                </thead>
                <tbody>
                  {game.activity.map((month) => (
                    <tr key={month.key}>
                      <th scope="row">{formatPeriodLabel(month.key)}</th>
                      <td>{month.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              {activeMonths} active month{activeMonths === 1 ? '' : 's'} ·{' '}
              {recentPlatinums.toLocaleString('en-US')} platinum
              {recentPlatinums === 1 ? '' : 's'} in the last 12 months
            </p>
          </section>

          <section aria-labelledby="latest-platinums-heading">
            <div className="mb-5">
              <h2
                id="latest-platinums-heading"
                className="font-headline text-2xl font-bold tracking-tight"
              >
                Latest platinums
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Fresh screenshots from trophy hunters who platinumed {game.name}.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {game.latestPlates.map((item, index) => (
                <PlatinumCard
                  key={item.platinum.id}
                  platinum={item.platinum}
                  user={item.user}
                  priority={index < 2}
                />
              ))}
            </div>
          </section>

          {game.topPlates.length >= 3 && (
            <section aria-labelledby="most-voted-heading">
              <div className="mb-5">
                <h2
                  id="most-voted-heading"
                  className="font-headline text-2xl font-bold tracking-tight"
                >
                  Most voted
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  The community&apos;s favorite platinums for {game.name}.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                {game.topPlates.map((item) => (
                  <PlatinumCard
                    key={`top-${item.platinum.id}`}
                    platinum={item.platinum}
                    user={item.user}
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="min-w-0 lg:order-2">
          <div className="space-y-6 lg:sticky lg:top-24">
            <div className={SIDEBAR_CARD}>
              <h2 className="font-headline text-xl font-bold tracking-tight">
                Top trophy hunters for this game
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Ranked by votes earned on their platinums here.
              </p>
              <ol className="mt-4 space-y-3">
                {game.topHunters.map((hunter, index) => (
                  <li key={hunter.user.id} className="flex items-center gap-3">
                    <span className="tabular w-5 shrink-0 text-sm font-bold text-muted-foreground">
                      {index + 1}
                    </span>
                    <Avatar className="h-8 w-8 shrink-0">
                      <AvatarImage
                        src={hunter.user.avatarUrl}
                        alt={hunter.user.username}
                      />
                      <AvatarFallback>
                        {hunter.user.username.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/u/${hunter.user.username}`}
                        className="block truncate text-sm font-semibold transition-colors hover:text-primary"
                      >
                        {hunter.user.username}
                      </Link>
                      <p className="tabular truncate text-xs text-muted-foreground">
                        {hunter.plateCount}{' '}
                        {hunter.plateCount === 1 ? 'platinum' : 'platinums'} ·{' '}
                        {hunter.votes} {hunter.votes === 1 ? 'vote' : 'votes'}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link
                href={exploreHref}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition-colors hover:text-primary/80"
              >
                Browse all in Explore
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>

            <div className={SIDEBAR_CARD}>
              <h2 className="font-headline text-xl font-bold tracking-tight">
                More games
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Other games with community platinums.
              </p>
              {otherGames.length > 0 ? (
                <ol className="mt-4 space-y-3">
                  {otherGames.map((other, index) => (
                    <li key={gamePath(other.ref)} className="flex items-start gap-3">
                      <span className="tabular w-5 shrink-0 text-sm font-bold text-muted-foreground">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={gamePath(other.ref)}
                          className="block truncate text-sm font-semibold transition-colors hover:text-primary"
                        >
                          {other.name}
                        </Link>
                        <p className="tabular truncate text-xs text-muted-foreground">
                          {other.plateCount}{' '}
                          {other.plateCount === 1 ? 'platinum' : 'platinums'} ·{' '}
                          {other.totalVotes.toLocaleString('en-US')}{' '}
                          {other.totalVotes === 1 ? 'vote' : 'votes'}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">
                  No other games yet.
                </p>
              )}
              <Link
                href="/games"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition-colors hover:text-primary/80"
              >
                Browse all games
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
