import Link from 'next/link';
import Image from 'next/image';
import { Eye, Trophy } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent } from '@/components/ui/card';
import { cn, isStoredImage } from '@/lib/utils';

export interface FameEntry {
  id: string;
  gameName: string;
  imageUrl: string;
  imageHint: string;
  isSpoiler: boolean;
  rank: number;
  votes: number;
  username: string | null;
  avatarUrl: string | null;
}

/**
 * Podium metal in the field's own inks: sunrise gold, console blue, ember
 * bronze. Keyed by the frozen rank so an archived month missing a deleted
 * champion keeps its podiums honest.
 */
const PODIUM_STYLES: Record<
  1 | 2 | 3,
  {
    borderColor: string;
    textColor: string;
    bgColor: string;
    shadowClass: string;
    order: string;
    lift: string;
    rankText: string;
    shine: string;
    mobileScale: string;
  }
> = {
  1: {
    borderColor: 'ring-2 ring-dusk-bright/65',
    textColor: 'text-[hsl(30_72%_32%)]',
    bgColor: 'bg-[hsl(44_92%_90%/0.8)]',
    shadowClass: 'shadow-champion',
    order: 'md:order-2',
    lift: 'md:-translate-y-28',
    rankText: 'Champion',
    shine: 'hsl(44 92% 72% / 0.7)',
    mobileScale: 'scale-[1.03]',
  },
  2: {
    borderColor: 'ring-1 ring-[hsl(211_30%_55%/0.5)]',
    textColor: 'text-[hsl(211_45%_32%)]',
    bgColor: 'bg-[hsl(206_45%_94%/0.85)]',
    shadowClass: '',
    order: 'md:order-1',
    lift: 'md:-translate-y-8',
    rankText: '2nd Place',
    shine: 'hsl(206 55% 82% / 0.65)',
    mobileScale: 'scale-[1.015]',
  },
  3: {
    borderColor: 'ring-1 ring-[hsl(24_55%_45%/0.5)]',
    textColor: 'text-[hsl(24_60%_34%)]',
    bgColor: 'bg-[hsl(28_65%_93%/0.85)]',
    shadowClass: '',
    order: 'md:order-3',
    lift: '',
    rankText: '3rd Place',
    shine: 'hsl(28 70% 72% / 0.65)',
    mobileScale: '',
  },
};

function SpoilerCover() {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-1 bg-secondary/70"
      aria-label="Spoiler protected screenshot"
    >
      <Eye className="h-4 w-4 text-muted-foreground" aria-hidden />
      <span className="field-mark text-[10px]">Spoiler protected</span>
    </div>
  );
}

function isPodiumRank(rank: number): rank is 1 | 2 | 3 {
  return rank === 1 || rank === 2 || rank === 3;
}

/**
 * Presentational board shared by the live Hall of Fame and the archive:
 * top-3 podium using each entry's own rank, then the rest in list rows.
 */
export function FameBoard({ entries }: { entries: FameEntry[] }) {
  const podiumEntries = entries.filter((entry) => isPodiumRank(entry.rank));
  const otherEntries = entries.filter((entry) => entry.rank > 3);

  return (
    <>
      {podiumEntries.length > 0 && (
        <div className="mx-auto mb-30 grid max-w-5xl grid-cols-1 items-end gap-8 pt-16 md:grid-cols-3">
          {podiumEntries.map((entry) => {
            const rank = entry.rank as 1 | 2 | 3;
            const styles = PODIUM_STYLES[rank];

            return (
              <div
                key={entry.id}
                className={cn(
                  'flex transform flex-col items-center transition-transform',
                  styles.order,
                  styles.lift,
                  styles.mobileScale,
                  'md:scale-100',
                )}
              >
                <h2 className={cn('field-mark mb-2', styles.textColor)}>
                  {styles.rankText}
                </h2>
                <Link
                  href={`/platinum/${entry.id}`}
                  className="w-full outline-none transition-transform duration-300 focus-visible:scale-[1.02]"
                >
                  <Card
                    style={{ ['--shine' as string]: styles.shine }}
                    className={cn(
                      'panel-solid group relative overflow-hidden rounded-xl text-center transition duration-300 hover:scale-[1.02] hover:shadow-[0_0_28px_-6px_var(--shine)] focus-visible:shadow-bloom',
                      styles.borderColor,
                      styles.bgColor,
                      styles.shadowClass,
                    )}
                  >
                    <span className="podium-shine" aria-hidden />
                    <div className="relative aspect-video overflow-hidden">
                      {entry.isSpoiler ? (
                        <SpoilerCover />
                      ) : (
                        <Image
                          src={entry.imageUrl}
                          alt={`Screenshot for ${entry.gameName}`}
                          fill
                          sizes="(max-width: 768px) 90vw, 30vw"
                          className="object-cover"
                          data-ai-hint={entry.imageHint}
                          unoptimized={isStoredImage(entry.imageUrl)}
                        />
                      )}
                    </div>
                    <CardContent className="p-4">
                      {entry.username && (
                        <div className="flex items-center justify-center gap-2">
                          <Avatar
                            className="h-8 w-8 border-2"
                            style={{
                              borderColor:
                                rank === 1
                                  ? 'hsl(38 88% 45% / 0.8)'
                                  : undefined,
                            }}
                          >
                            <AvatarImage
                              src={entry.avatarUrl ?? undefined}
                              alt={entry.username}
                            />
                            <AvatarFallback>
                              {entry.username.slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span className="truncate font-semibold">
                            {entry.username}
                          </span>
                        </div>
                      )}
                      <h3
                        className={cn(
                          'mt-2 truncate text-lg font-medium',
                          rank === 1 &&
                            'font-headline font-bold text-[hsl(30_72%_30%)]',
                        )}
                      >
                        {entry.gameName}
                      </h3>
                      <div
                        className={cn(
                          'mt-2 flex items-center justify-center gap-2 font-bold',
                          styles.textColor,
                        )}
                      >
                        <span className="tabular">{entry.votes}</span>
                        <Trophy className="h-5 w-5" aria-hidden />
                        <span className="font-medium">Monthly Votes</span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {otherEntries.length > 0 && (
        <div className="mx-auto max-w-4xl">
          <h2 className="mb-6 text-center font-headline text-2xl font-bold">
            Rest of the Top 10
          </h2>
          <ul className="space-y-4">
            {otherEntries.map((entry) => (
              <li key={entry.id}>
                <Link
                  href={`/platinum/${entry.id}`}
                  className="block rounded-xl outline-none transition-shadow duration-300 focus-visible:shadow-bloom"
                >
                  <Card className="panel-solid flex items-center gap-4 rounded-xl p-3 transition duration-300 hover:shadow-glow sm:p-4">
                    <div className="tabular w-12 shrink-0 text-center text-2xl font-bold text-muted-foreground sm:text-3xl">
                      #{entry.rank}
                    </div>
                    <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-md sm:w-32">
                      {entry.isSpoiler ? (
                        <SpoilerCover />
                      ) : (
                        <Image
                          src={entry.imageUrl}
                          alt={`Screenshot for ${entry.gameName}`}
                          fill
                          sizes="(min-width: 640px) 128px, 96px"
                          className="object-cover"
                          data-ai-hint={entry.imageHint}
                          unoptimized={isStoredImage(entry.imageUrl)}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-semibold sm:text-lg">
                        {entry.gameName}
                      </h3>
                      {entry.username && (
                        <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                          <Avatar className="h-5 w-5">
                            <AvatarImage
                              src={entry.avatarUrl ?? undefined}
                              alt={entry.username}
                            />
                            <AvatarFallback>
                              {entry.username.slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span className="truncate">{entry.username}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end text-right">
                      <div className="tabular flex items-center gap-2 text-base font-bold text-live sm:text-lg">
                        <span>{entry.votes}</span>
                        <Trophy className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden />
                      </div>
                      <span className="hidden text-xs text-muted-foreground sm:block">
                        Monthly Votes
                      </span>
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
