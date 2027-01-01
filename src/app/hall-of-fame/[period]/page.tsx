import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Archive, Award, ChevronLeft, ChevronRight } from 'lucide-react';
import { FameBoard, type FameEntry } from '@/components/hall-of-fame/fame-board';
import { getArchivedPeriods, getArchivedRanking } from '@/lib/history';
import {
  formatPeriodLabel,
  getArchiveNeighbors,
  getCurrentPeriod,
  isPeriodKey,
} from '@/lib/period';
import { cn } from '@/lib/utils';

type Props = {
  params: Promise<{ period: string }>;
};

// The archive's frozen rows are immutable, but the root layout reads the
// per-request CSP nonce from `headers()`, which makes the whole tree dynamic.
// Mixing that with ISR/`generateStaticParams` throws DYNAMIC_SERVER_USAGE for
// periods that were not known at build time, so render this route dynamically.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props) {
  const { period } = await params;
  if (
    !isPeriodKey(period) ||
    period >= getCurrentPeriod()
  ) {
    return { title: 'Hall of Fame | Platinum Showcase' };
  }
  const label = formatPeriodLabel(period);
  return {
    title: `Hall of Fame — ${label} | Platinum Showcase`,
    description: `The final platinum standings for ${label}: the most-voted trophy screenshots of the month, frozen when the polls closed.`,
    alternates: { canonical: `/hall-of-fame/${period}` },
  };
}

export default async function HallOfFameArchivePage({ params }: Props) {
  const { period } = await params;
  const periods = await getArchivedPeriods();

  if (
    !isPeriodKey(period) ||
    period >= getCurrentPeriod() ||
    !periods.includes(period)
  ) {
    notFound();
  }

  const ranking = await getArchivedRanking(period, 10);
  const { newer, older } = getArchiveNeighbors(periods, period);
  const label = formatPeriodLabel(period);

  const entries: FameEntry[] = ranking.entries.map((entry) => ({
    id: entry.id,
    gameName: entry.gameName,
    imageUrl: entry.imageUrl,
    imageHint: entry.imageHint,
    isSpoiler: entry.isSpoiler,
    rank: entry.rank,
    votes: entry.votes,
    username: entry.username,
    avatarUrl: entry.avatarUrl,
  }));

  return (
    <div className="container py-8 md:py-12">
      <div className="mb-16 text-center">
        <Archive className="mx-auto h-14 w-14 text-dusk" aria-hidden />
        <p className="field-mark mt-2">Hall of Fame archive</p>
        <h1 className="mt-1 font-headline text-4xl font-bold tracking-tight text-balance md:text-5xl">
          {label}
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-lg text-muted-foreground">
          The global final standings of {label}, frozen when the polls closed.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-sm font-semibold">
          <Link
            href="/hall-of-fame"
            className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/40 px-3.5 py-1.5 text-primary transition-colors hover:bg-background/70"
          >
            <Award className="h-3.5 w-3.5" aria-hidden />
            Live board
          </Link>
        </div>

        <nav
          aria-label="Archived months"
          className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2"
        >
          {periods.map((availablePeriod) => (
            <Link
              key={availablePeriod}
              href={`/hall-of-fame/${availablePeriod}`}
              aria-current={availablePeriod === period ? 'page' : undefined}
              className={cn(
                'rounded-full border border-border/70 px-3 py-1 text-xs font-semibold transition-colors',
                availablePeriod === period
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-background/40 text-muted-foreground hover:text-foreground',
              )}
            >
              {formatPeriodLabel(availablePeriod)}
            </Link>
          ))}
        </nav>

        {(older || newer) && (
          <div className="mx-auto mt-4 flex max-w-2xl items-center justify-between gap-3 text-sm font-semibold">
            {older ? (
              <Link
                href={`/hall-of-fame/${older}`}
                rel="prev"
                className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
                {formatPeriodLabel(older)}
              </Link>
            ) : (
              <span />
            )}
            {newer ? (
              <Link
                href={`/hall-of-fame/${newer}`}
                rel="next"
                className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
              >
                {formatPeriodLabel(newer)}
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : (
              <span />
            )}
          </div>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="mx-auto max-w-2xl rounded-2xl border border-dashed border-border p-12 text-center">
          <Archive className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden />
          <h2 className="mt-4 font-headline text-xl font-bold">
            No plates left from this month.
          </h2>
          <p className="mt-2 text-muted-foreground">
            The frozen standings for {label} no longer point at displayable screenshots.
            Check another archived month or the live board.
          </p>
          <Link
            href="/hall-of-fame"
            className="mt-4 inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            Back to the live board
          </Link>
        </div>
      ) : (
        <FameBoard entries={entries} />
      )}
    </div>
  );
}
