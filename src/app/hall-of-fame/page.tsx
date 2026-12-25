
import { redirect } from 'next/navigation';
import {
  getFollowingMonthlyRanking,
  getMonthlyRanking,
  getUsersByIds,
  type User,
} from '@/lib/data';
import {
  getHunterLeaderboard,
  getViewerHunterStanding,
} from '@/lib/hunter-rankings';
import { auth } from '@/auth';
import { Archive, Trophy, Award, Users } from 'lucide-react';
import Link from 'next/link';
import { HunterLeaderboard } from '@/components/hall-of-fame/hunter-leaderboard';
import { FameBoard, type FameEntry } from '@/components/hall-of-fame/fame-board';
import { getArchivedPeriods } from '@/lib/history';
import { cn } from '@/lib/utils';
import { daysUntilMonthEnd, formatPeriodLabel, monthYearLabel } from '@/lib/period';

export const metadata = {
  title: 'Hall of Fame | Platinum Showcase',
  alternates: { canonical: '/hall-of-fame' },
};

type Props = {
  searchParams: Promise<{ scope?: string; board?: string }>;
};

export default async function HallOfFamePage({ searchParams }: Props) {
  const { scope: rawScope, board: rawBoard } = await searchParams;
  const scope = rawScope === 'circle' ? 'circle' : 'global';
  const board = rawBoard === 'hunters' ? 'hunters' : 'plates';
  const isHunterBoard = board === 'hunters';

  const session = await auth();
  const userId = session?.user?.id;

  // "My circle" is per-account; anonymous visitors sign in first.
  if (scope === 'circle' && !userId) {
    redirect(
      `/login?callbackUrl=/hall-of-fame%3F${
        isHunterBoard ? 'board%3Dhunters%26' : ''
      }scope%3Dcircle`,
    );
  }

  const [rankedPlatinums, hunterBoard, hunterStanding, archivedPeriods] = await Promise.all([
    isHunterBoard
      ? Promise.resolve([])
      : scope === 'circle'
        ? getFollowingMonthlyRanking(userId!, 10, userId)
        : getMonthlyRanking(10, userId),
    isHunterBoard
      ? getHunterLeaderboard({ scope, viewerId: userId })
      : Promise.resolve(null),
    isHunterBoard && userId
      ? getViewerHunterStanding(userId)
      : Promise.resolve(null),
    getArchivedPeriods(),
  ]);
  const users = await getUsersByIds(rankedPlatinums.map((p) => p.userId));

  const getUserById = (userId: string): User | undefined => users.find(u => u.id === userId);

  const now = new Date();
  const monthYear = monthYearLabel(now);
  const daysLeft = daysUntilMonthEnd(now);

  const boardEntries: FameEntry[] = rankedPlatinums.map((platinum, index) => {
    const user = getUserById(platinum.userId);
    return {
      id: platinum.id,
      gameName: platinum.gameName,
      imageUrl: platinum.imageUrl,
      imageHint: platinum.imageHint,
      isSpoiler: platinum.isSpoiler,
      rank: index + 1,
      votes: platinum.monthlyVotes,
      username: user?.username ?? null,
      avatarUrl: user?.avatarUrl ?? null,
    };
  });

  return (
    <div className="container py-8 md:py-12">
      <div className="text-center mb-16">
        <Award className="mx-auto h-14 w-14 text-dusk" />
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight font-headline mt-2 text-balance">Monthly Hall of Fame</h1>
        <p className="mt-3 text-lg text-muted-foreground max-w-2xl mx-auto">
          {isHunterBoard
            ? scope === 'circle'
              ? `The trophy hunters your circle is voting for in ${monthYear.toLowerCase()}.`
              : `The trophy hunters earning the most votes in ${monthYear.toLowerCase()}.`
            : scope === 'circle'
              ? `The favorites among the trophy hunters you follow in ${monthYear.toLowerCase()}.`
              : `The community's favorite platinum screenshots of ${monthYear.toLowerCase()}.`}
        </p>
        <p className="field-mark mt-3">
          {daysLeft === 0 ? (
            <span>Final day of voting</span>
          ) : (
            <>The polls close in <span className="tabular font-semibold text-foreground">{daysLeft}</span> {daysLeft === 1 ? 'day' : 'days'}</>
          )}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex rounded-full border border-border/70 bg-background/40 p-0.5 text-xs">
            <Link
              href={
                scope === 'circle'
                  ? '/hall-of-fame?scope=circle'
                  : '/hall-of-fame'
              }
              aria-current={!isHunterBoard ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition-colors',
                !isHunterBoard
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Award className="h-3.5 w-3.5" aria-hidden />
              Platinums
            </Link>
            <Link
              href={
                scope === 'circle'
                  ? '/hall-of-fame?board=hunters&scope=circle'
                  : '/hall-of-fame?board=hunters'
              }
              aria-current={isHunterBoard ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition-colors',
                isHunterBoard
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Users className="h-3.5 w-3.5" aria-hidden />
              Trophy hunters
            </Link>
          </div>
          <div className="inline-flex rounded-full border border-border/70 bg-background/40 p-0.5 text-xs">
            <Link
              href={
                isHunterBoard ? '/hall-of-fame?board=hunters' : '/hall-of-fame'
              }
              aria-current={scope === 'global' ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition-colors',
                scope === 'global'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Trophy className="h-3.5 w-3.5" aria-hidden />
              Global
            </Link>
            <Link
              href={
                isHunterBoard
                  ? '/hall-of-fame?board=hunters&scope=circle'
                  : '/hall-of-fame?scope=circle'
              }
              aria-current={scope === 'circle' ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition-colors',
                scope === 'circle'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Users className="h-3.5 w-3.5" aria-hidden />
              My circle
            </Link>
          </div>
        </div>
        {archivedPeriods.length > 0 && (
          <p className="mt-4 text-sm">
            <Link
              href={`/hall-of-fame/${archivedPeriods[0]}`}
              className="inline-flex items-center gap-1.5 font-semibold text-primary underline-offset-4 hover:underline"
            >
              <Archive className="h-4 w-4" aria-hidden />
              Past champions — {formatPeriodLabel(archivedPeriods[0]!)}
            </Link>
          </p>
        )}
      </div>

      {isHunterBoard && hunterBoard ? (
        <HunterLeaderboard
          items={hunterBoard.items}
          total={hunterBoard.total}
          standing={hunterStanding}
          scope={scope}
          isSignedIn={Boolean(userId)}
          periodLabel={monthYear.toLowerCase()}
        />
      ) : rankedPlatinums.length === 0 ? (
        <div className="mx-auto max-w-2xl rounded-2xl border border-dashed border-border p-12 text-center">
          {scope === 'circle' ? (
            <>
              <Users className="mx-auto h-10 w-10 text-muted-foreground" />
              <h2 className="mt-4 font-headline text-xl font-bold">No votes in your circle yet.</h2>
              <p className="mt-2 text-muted-foreground">
                Follow trophy hunters to build your circle, or vote on the freshest platinums so your favorites climb the board.
              </p>
              <Link
                href="/explore"
                className="mt-4 inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                Explore and follow trophy hunters
              </Link>
            </>
          ) : (
            <>
              <Trophy className="mx-auto h-10 w-10 text-muted-foreground" />
              <h2 className="mt-4 font-headline text-xl font-bold">The podium is empty this month.</h2>
              <p className="mt-2 text-muted-foreground">Vote on the freshest platinums or upload your own — the first champion of {monthYear} is undecided.</p>
            </>
          )}
        </div>
      ) : (
        <FameBoard entries={boardEntries} />
      )}
    </div>
  );
}
