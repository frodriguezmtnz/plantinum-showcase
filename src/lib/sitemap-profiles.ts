import { prisma } from '@/lib/prisma';

const PUBLIC_PLATINUM_WHERE = { moderationStatus: 'PUBLISHED' as const };

export interface PublicProfileSitemapEntry {
  username: string;
  lastModified: Date;
}

export interface LatestProfileModifiedInput {
  createdAt: Date;
  usernameChangedAt: Date | null;
  /** Newest PUBLISHED platinum upload, or null when the profile has none. */
  latestPlatinumAt: Date | null;
}

/**
 * Best-effort freshness hint for a public profile URL: the newest of account
 * creation, handle change and latest published platinum upload. Bio, avatar,
 * PSN links and votes have no timestamp (or deletion), so they are left out on
 * purpose instead of pretending the sitemap knows about them.
 */
export function latestProfileModified({
  createdAt,
  usernameChangedAt,
  latestPlatinumAt,
}: LatestProfileModifiedInput): Date {
  return [createdAt, usernameChangedAt, latestPlatinumAt].reduce<Date>(
    (latest, date) =>
      date !== null && date.getTime() > latest.getTime() ? date : latest,
    createdAt,
  );
}

/**
 * Public profiles for the sitemap, paginated in the same order the sitemap
 * always used (newest accounts first). Only accounts with a username and at
 * least one PUBLISHED platinum qualify, matching the thin-content guard.
 */
export async function getPublicProfileSitemapEntries(options: {
  skip: number;
  take: number;
}): Promise<PublicProfileSitemapEntry[]> {
  const users = await prisma.user.findMany({
    where: {
      username: { not: null },
      platinums: { some: PUBLIC_PLATINUM_WHERE },
    },
    select: {
      username: true,
      createdAt: true,
      usernameChangedAt: true,
      platinums: {
        where: PUBLIC_PLATINUM_WHERE,
        select: { createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: options.skip,
    take: options.take,
  });

  return users.flatMap((user) =>
    user.username
      ? [
          {
            username: user.username,
            lastModified: latestProfileModified({
              createdAt: user.createdAt,
              usernameChangedAt: user.usernameChangedAt,
              latestPlatinumAt: user.platinums[0]?.createdAt ?? null,
            }),
          },
        ]
      : [],
  );
}
