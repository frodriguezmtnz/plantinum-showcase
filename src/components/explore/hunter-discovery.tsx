import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { FollowButton } from '@/components/shared/follow-button';
import {
  formatSuggestionReason,
} from '@/lib/hunter-discovery-core';
import { getHunterSuggestions, getMutualHunters } from '@/lib/hunter-discovery';

/**
 * Signed-in discovery block on Explore: mutuals at a glance plus a few
 * signal-backed hunter suggestions that disappear as soon as they are followed
 * (FollowButton calls router.refresh()).
 */
export async function HunterDiscovery({ viewerId }: { viewerId: string }) {
  const [mutuals, suggestions] = await Promise.all([
    getMutualHunters(viewerId),
    getHunterSuggestions(viewerId),
  ]);

  if (mutuals.length === 0 && suggestions.length === 0) return null;

  return (
    <section
      aria-labelledby="discover-hunters-heading"
      className="panel-solid mb-8 rounded-2xl p-5 md:p-6"
    >
      <div>
        <p className="field-mark">Community</p>
        <h2
          id="discover-hunters-heading"
          className="font-headline mt-1 text-2xl font-bold tracking-tight"
        >
          Discover trophy hunters
        </h2>
      </div>

      {mutuals.length > 0 && (
        <div className="mt-4">
          <h3 className="field-mark">Your mutuals</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {mutuals.map((hunter) => (
              <li key={hunter.id}>
                <Link
                  href={`/u/${hunter.username}`}
                  className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-background/40 py-1 pl-1 pr-3 text-sm font-semibold transition-colors hover:border-border hover:bg-popover"
                >
                  <Avatar className="h-7 w-7">
                    <AvatarImage src={hunter.avatarUrl} alt="" />
                    <AvatarFallback>
                      {hunter.username.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span>@{hunter.username}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className={mutuals.length > 0 ? 'mt-5' : 'mt-4'}>
          <h3 className="field-mark">Hunters you may know</h3>
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((hunter) => {
              const reason = formatSuggestionReason(hunter.reason);
              return (
                <li
                  key={hunter.id}
                  className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/40 p-3"
                >
                  <Avatar className="h-10 w-10 shrink-0 border border-border/60">
                    <AvatarImage src={hunter.avatarUrl} alt="" />
                    <AvatarFallback>
                      {hunter.username.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/u/${hunter.username}`}
                      className="block truncate font-semibold transition-colors hover:text-primary"
                    >
                      @{hunter.username}
                    </Link>
                    <p
                      className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground"
                      title={reason}
                    >
                      {reason}
                    </p>
                  </div>
                  <FollowButton
                    username={hunter.username}
                    initialIsFollowing={false}
                    size="sm"
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
