import Image from 'next/image';
import Link from 'next/link';
import { Eye } from 'lucide-react';
import type { User } from '@/lib/data';
import type { RecapData } from '@/lib/recap-data';
import type { RecapPodium } from '@/lib/recap';
import { formatPeriodLabel } from '@/lib/period';
import { cn, isStoredImage } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { PlatinumCard } from '@/components/shared/platinum-card';
import {
  ProfilePaceBars,
  ProfilePlatformDonut,
} from '@/components/profile/profile-charts';
import { ShareProfileButton } from '@/components/profile/share-profile-button';

interface YearRecapProps {
  username: string;
  user: User;
  data: RecapData;
}

function StatTile({
  label,
  value,
  hint,
  dataStat,
}: {
  label: string;
  value: string;
  hint: string;
  dataStat: string;
}) {
  return (
    <div className="panel-solid min-w-0 rounded-2xl p-5" data-stat={dataStat}>
      <p className="field-mark">{label}</p>
      <p className="tabular mt-1 font-headline text-2xl font-bold leading-tight">
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

const PODIUM_BADGE_STYLES: Record<number, { label: string; className: string }> = {
  1: {
    label: '1st',
    className: 'bg-[hsl(44_92%_90%/0.8)] text-[hsl(30_72%_32%)]',
  },
  2: {
    label: '2nd',
    className: 'bg-[hsl(206_45%_94%/0.85)] text-[hsl(211_45%_32%)]',
  },
  3: {
    label: '3rd',
    className: 'bg-[hsl(28_65%_93%/0.85)] text-[hsl(24_60%_34%)]',
  },
};

function PodiumRow({ podium }: { podium: RecapPodium }) {
  const badge = PODIUM_BADGE_STYLES[podium.rank] ?? {
    label: `#${podium.rank}`,
    className: 'bg-secondary text-secondary-foreground',
  };
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border/60 bg-background/40 p-3 sm:flex-nowrap sm:gap-4">
      <span
        className={cn(
          'tabular inline-flex w-11 shrink-0 items-center justify-center rounded-full px-2.5 py-1 text-xs font-bold',
          badge.className,
        )}
      >
        {badge.label}
      </span>
      <div className="min-w-0 flex-1">
        {podium.platinumId ? (
          <Link
            href={`/platinum/${podium.platinumId}`}
            className="block truncate font-semibold transition-colors hover:text-primary"
          >
            {podium.gameName}
          </Link>
        ) : (
          <p className="truncate font-semibold">{podium.gameName}</p>
        )}
        <p className="text-xs text-muted-foreground">
          {formatPeriodLabel(podium.period)} ·{' '}
          <span className="tabular">{podium.votes}</span> vote
          {podium.votes === 1 ? '' : 's'} in the monthly race
        </p>
      </div>
      <Link
        href={`/hall-of-fame/${podium.period}`}
        className="shrink-0 text-xs font-semibold text-primary underline-offset-4 hover:underline"
      >
        View month →
      </Link>
    </li>
  );
}

function TopPlateSection({ username, data }: { username: string; data: RecapData }) {
  const topPlate = data.topPlate;
  if (!topPlate) return null;
  const { platinum, votesInYear, earnedMonth } = topPlate;
  const earnedYear = Number(earnedMonth.slice(0, 4));
  const title = platinum.title ?? platinum.gameName;
  const isStored = isStoredImage(platinum.imageUrl);

  return (
    <section aria-labelledby="recap-top-plate-heading" className="min-w-0">
      <h2
        id="recap-top-plate-heading"
        className="mb-4 font-headline text-2xl font-bold tracking-tight md:text-3xl"
      >
        Top plate of the year
      </h2>
      <div className="panel-solid grid min-w-0 overflow-hidden rounded-2xl md:grid-cols-[1.15fr_1fr]">
        <div className="relative aspect-video overflow-hidden bg-muted">
          {platinum.isSpoiler ? (
            <div
              className="flex h-full w-full flex-col items-center justify-center gap-1 bg-secondary/70"
              aria-label="Spoiler protected screenshot"
            >
              <Eye className="h-5 w-5 text-muted-foreground" aria-hidden />
              <span className="field-mark text-[10px]">Spoiler protected</span>
            </div>
          ) : (
            <Link
              href={`/platinum/${platinum.id}`}
              aria-label={`View ${title}`}
              className="block h-full w-full"
            >
              <Image
                src={platinum.imageUrl}
                alt={`Platinum screenshot for ${platinum.gameName}`}
                width={platinum.width}
                height={platinum.height}
                className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                data-ai-hint={platinum.imageHint}
                unoptimized={isStored}
              />
            </Link>
          )}
        </div>
        <div className="flex min-w-0 flex-col justify-center gap-3 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-border px-2 py-0.5 text-xs font-semibold">
              {platinum.platform}
            </span>
            <span className="field-mark">
              Earned {formatPeriodLabel(earnedMonth)}
            </span>
          </div>
          <h3 className="min-w-0 break-words font-headline text-2xl font-bold leading-tight">
            <Link
              href={`/platinum/${platinum.id}`}
              className="transition-colors hover:text-primary"
            >
              {title}
            </Link>
          </h3>
          {platinum.title && platinum.title !== platinum.gameName && (
            <p className="text-sm text-muted-foreground">{platinum.gameName}</p>
          )}
          {earnedYear !== data.year && (
            <p className="text-sm text-muted-foreground">
              Earned in {earnedYear} and still collecting votes in {data.year}.
            </p>
          )}
          <p className="text-sm">
            <span className="tabular text-lg font-bold text-live">
              {votesInYear}
            </span>{' '}
            vote{votesInYear === 1 ? '' : 's'} received in {data.year}
          </p>
          <Link
            href={`/platinum/${platinum.id}`}
            className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            View {username}&apos;s plate →
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Public yearly recap page body: hero, stats, charts, top plate, grid, podiums. */
export function YearRecap({ username, user, data }: YearRecapProps) {
  const { stats, year } = data;
  const hasPlatinums = stats.totalPlatinums > 0;
  const recapPath = `/u/${username}/recap/${year}`;

  return (
    <div className="container py-8 md:py-12">
      <header className="mb-8 flex flex-col items-center text-center">
        <p className="field-mark">Year in review</p>
        <h1 className="mt-2 font-headline text-4xl font-bold tracking-tight text-balance md:text-5xl">
          {username} · {year}
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
          Published platinums earned, votes received and podium finishes from{' '}
          {year}, counted on the Europe/Madrid calendar.
        </p>
        <div className="mt-5 flex items-center gap-2">
          <Link
            href={`/u/${username}`}
            aria-label={`View ${username}'s profile`}
            className="inline-flex min-w-0 items-center gap-2 rounded-full border border-border/70 bg-background/40 px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-background/70"
          >
            <Avatar className="h-8 w-8 border-2 border-primary">
              <AvatarImage src={user.avatarUrl} alt={username} />
              <AvatarFallback>
                {username.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="truncate">{username}</span>
          </Link>
          <ShareProfileButton
            username={username}
            urlPath={recapPath}
            shareTitle={`${username}'s ${year} Platinum Recap`}
            label={`Share ${username}'s ${year} recap`}
          />
        </div>

        {data.availableYears.length > 1 && (
          <nav
            aria-label="Recap years"
            className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2"
          >
            {data.availableYears.map((availableYear) => (
              <Link
                key={availableYear}
                href={`/u/${username}/recap/${availableYear}`}
                aria-current={availableYear === year ? 'page' : undefined}
                className={cn(
                  'rounded-full border border-border/70 px-3 py-1 text-xs font-semibold transition-colors',
                  availableYear === year
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background/40 text-muted-foreground hover:text-foreground',
                )}
              >
                {availableYear}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <div className="min-w-0 space-y-12">
        <section aria-label="Year totals" className="min-w-0 space-y-3">
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile
              dataStat="recap-platinums"
              label={`Platinums in ${year}`}
              value={String(stats.totalPlatinums)}
              hint={`Published platinums earned in ${year}`}
            />
            <StatTile
              dataStat="recap-votes"
              label="Votes received"
              value={String(stats.votesReceived)}
              hint={`Votes on published platinums during ${year}`}
            />
            <StatTile
              dataStat="recap-active-months"
              label="Active months"
              value={`${stats.activeMonths} / 12`}
              hint="Months with at least one platinum"
            />
            <StatTile
              dataStat="recap-streak"
              label="Longest streak"
              value={`${stats.longestStreak} ${stats.longestStreak === 1 ? 'month' : 'months'}`}
              hint={`Consecutive active months in ${year}`}
            />
            <StatTile
              dataStat="recap-best-month"
              label="Best month"
              value={
                stats.bestMonth
                  ? `${stats.bestMonth.count} platinum${stats.bestMonth.count === 1 ? '' : 's'}`
                  : '0 platinums'
              }
              hint={
                stats.bestMonth
                  ? formatPeriodLabel(stats.bestMonth.key)
                  : `No platinums in ${year}`
              }
            />
            <StatTile
              dataStat="recap-average"
              label="Monthly average"
              value={stats.averagePerActiveMonth.toFixed(1)}
              hint={`Platinums per active month · ${stats.activeMonths} total`}
            />
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {stats.comparison.label}
          </p>
        </section>

        <div className="grid min-w-0 gap-4 lg:grid-cols-[1.35fr_1fr]">
          <section
            aria-labelledby="recap-pace-heading"
            className="panel-solid min-w-0 overflow-hidden rounded-2xl p-6"
          >
            <h2 id="recap-pace-heading" className="field-mark">
              Platinum pace
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Platinums per month in {year}.
            </p>
            {hasPlatinums ? (
              <div className="mt-4 min-w-0">
                <ProfilePaceBars months={stats.months} />
                <table className="sr-only">
                  <caption>Platinum pace by month in {year}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Month</th>
                      <th scope="col">Platinums</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.months.map((month) => (
                      <tr key={month.key}>
                        <th scope="row">{formatPeriodLabel(month.key)}</th>
                        <td>{month.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-foreground">
                No platinums earned in {year}.
              </p>
            )}
          </section>

          <section
            aria-labelledby="recap-platforms-heading"
            className="panel-solid min-w-0 overflow-hidden rounded-2xl p-6"
          >
            <h2 id="recap-platforms-heading" className="field-mark">
              Platforms
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Where {year}&apos;s platinums were earned.
            </p>
            {stats.platforms.length > 0 ? (
              <div className="min-w-0">
                <ProfilePlatformDonut platforms={stats.platforms} />
                <table className="sr-only">
                  <caption>Platinums earned by platform in {year}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Platform</th>
                      <th scope="col">Platinums</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.platforms.map(({ platform, count }) => (
                      <tr key={platform}>
                        <th scope="row">{platform}</th>
                        <td>{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-foreground">
                No platinums earned in {year} to split by platform.
              </p>
            )}
          </section>
        </div>

        {data.topPlate && <TopPlateSection username={username} data={data} />}

        {data.grid.total > 0 && (
          <section aria-labelledby="recap-grid-heading" className="min-w-0">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <h2
                id="recap-grid-heading"
                className="font-headline text-2xl font-bold tracking-tight md:text-3xl"
              >
                Platinums earned in {year}
              </h2>
              <p className="text-sm text-muted-foreground">
                <span className="tabular font-semibold text-foreground">
                  {data.grid.total}
                </span>{' '}
                total
              </p>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {data.grid.items.map((platinum, index) => (
                <PlatinumCard
                  key={platinum.id}
                  platinum={platinum}
                  user={user}
                  priority={index < 3}
                />
              ))}
            </div>
            {data.grid.total > data.grid.items.length && (
              <p className="mt-6 text-center text-sm text-muted-foreground">
                Showing {data.grid.items.length} of {data.grid.total} platinums
                earned in {year}.{' '}
                <Link
                  href={`/u/${username}?tab=gallery`}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  See the full gallery →
                </Link>
              </p>
            )}
          </section>
        )}

        {data.podiums.length > 0 && (
          <section aria-labelledby="recap-podiums-heading" className="min-w-0">
            <h2
              id="recap-podiums-heading"
              className="mb-4 font-headline text-2xl font-bold tracking-tight md:text-3xl"
            >
              Podium finishes
            </h2>
            <div className="panel-solid min-w-0 rounded-2xl p-4 sm:p-6">
              <p className="mb-4 text-sm text-muted-foreground">
                Frozen monthly podiums from the Hall of Fame archive.
              </p>
              <ol className="space-y-3">
                {data.podiums.map((podium) => (
                  <PodiumRow
                    key={`${podium.period}-${podium.rank}`}
                    podium={podium}
                  />
                ))}
              </ol>
            </div>
          </section>
        )}

        <p className="text-center text-xs text-muted-foreground">
          Numbers are computed live from published platinums, community votes and
          frozen monthly results. Hidden and under-review platinums are never
          counted.{' '}
          <Link
            href={`/u/${username}`}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            Back to {username}&apos;s profile
          </Link>
        </p>
      </div>
    </div>
  );
}
