import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { Gamepad2 } from 'lucide-react';
import type { Metadata } from 'next';
import { getOrphanUnlinkedGameGroups } from '@/lib/igdb-unlinked';
import { LinkGameGroupRow } from '@/components/admin/link-game-group-row';
import { EmptyState } from '@/components/shared/empty-state';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Unlinked games | Platinum Showcase',
};

/**
 * Moderator view of published games with no IGDB/RAWG link whose title does
 * not merge into an existing linked game. They are invisible on `/games` and
 * have no game page until someone links them; the daily cron retries the exact
 * match automatically, and here a moderator can force it or pick the game by
 * hand.
 */
export default async function AdminUnlinkedGamesPage() {
  const groups = await getOrphanUnlinkedGameGroups();

  return (
    <div className="container max-w-4xl py-8 md:py-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Gamepad2 className="h-7 w-7 text-primary" aria-hidden />
          <div>
            <h1 className="text-3xl font-bold font-headline">Unlinked games</h1>
            <p className="text-sm text-muted-foreground">
              {groups.length} published{' '}
              {groups.length === 1 ? 'title is' : 'titles are'} not linked to IGDB
            </p>
          </div>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href="/admin/reports">Back to moderation</Link>
        </Button>
      </div>

      <p className="mb-6 text-sm text-muted-foreground">
        These games have published platinums but no IGDB link, so they do not
        appear on <code>/games</code> and have no game page. The daily cron
        retries an exact IGDB match; use <strong>Auto-link</strong> to retry
        now, or <strong>Pick manually</strong> when the title differs from
        IGDB’s name.
      </p>

      {groups.length === 0 ? (
        <EmptyState
          icon={Gamepad2}
          title="Everything is linked"
          description="Every published game has an IGDB id (or merges by name into one that does). Nothing to fix here."
        />
      ) : (
        <ul className="space-y-3">
          {groups.map((group) => (
            <LinkGameGroupRow
              key={group.gameName}
              gameName={group.gameName}
              plateCount={group.plateCount}
              platforms={group.platforms}
              latestLabel={`latest ${formatDistanceToNow(group.latestAt, { addSuffix: true })}`}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
