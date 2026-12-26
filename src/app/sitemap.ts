import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { getArchivedPeriods } from "@/lib/history";
import { gamePath, getPublicGameIds } from "@/lib/game-pages";
import { recapPath } from "@/lib/recap";
import { getPublicRecapEntries } from "@/lib/recap-data";
import { getSiteUrl } from "@/lib/site";

export const revalidate = 3600;

// Plates and profiles are paginated instead of truncated at a fixed cap.
// Each chunk stays far below Google's 50,000 URL limit per sitemap file.
const PAGE_SIZE = 5000;

const staticRoutes: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "", priority: 1, changeFrequency: "daily" },
  { path: "/explore", priority: 0.9, changeFrequency: "daily" },
  { path: "/hall-of-fame", priority: 0.9, changeFrequency: "daily" },
  { path: "/about", priority: 0.5, changeFrequency: "monthly" },
  { path: "/pricing", priority: 0.5, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.5, changeFrequency: "monthly" },
  { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
];

// Only plates the public can actually open: non-published ones 404 for
// everyone but their owner or a moderator, and they are noindex.
const PUBLIC_PLATINUM_WHERE = { moderationStatus: "PUBLISHED" as const };

// Only profiles with at least one public plate: accounts with nothing to show
// are thin/empty pages for search engines.
const PUBLIC_PROFILE_WHERE = {
  username: { not: null },
  platinums: { some: PUBLIC_PLATINUM_WHERE },
};

export async function generateSitemaps() {
  const [platinumCount, profileCount, games, recapEntries] = await Promise.all([
    prisma.platinum.count({ where: PUBLIC_PLATINUM_WHERE }),
    prisma.user.count({ where: PUBLIC_PROFILE_WHERE }),
    getPublicGameIds(),
    getPublicRecapEntries(),
  ]);
  const chunks = Math.max(
    1,
    Math.ceil(platinumCount / PAGE_SIZE),
    Math.ceil(profileCount / PAGE_SIZE),
    Math.ceil(games.length / PAGE_SIZE),
    Math.ceil(recapEntries.length / PAGE_SIZE),
  );
  return Array.from({ length: chunks }, (_, id) => ({ id }));
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const rawId = await props.id;
  const page = Math.max(0, Number.parseInt(rawId, 10) || 0);
  const skip = page * PAGE_SIZE;
  const base = getSiteUrl();

  const [platinums, users, games, recapEntries, archivedPeriods] =
    await Promise.all([
      prisma.platinum.findMany({
        where: PUBLIC_PLATINUM_WHERE,
        select: { id: true, platinumDate: true },
        orderBy: [{ platinumDate: "desc" }, { id: "desc" }],
        skip,
        take: PAGE_SIZE,
      }),
      prisma.user.findMany({
        where: PUBLIC_PROFILE_WHERE,
        select: { username: true, createdAt: true, usernameChangedAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: PAGE_SIZE,
      }),
      getPublicGameIds(),
      getPublicRecapEntries(),
      page === 0 ? getArchivedPeriods() : Promise.resolve([]),
    ]);
  const gamePage = games.slice(skip, skip + PAGE_SIZE);
  const recapPage = recapEntries.slice(skip, skip + PAGE_SIZE);

  return [
    ...(page === 0
      ? staticRoutes.map((route) => ({
          url: `${base}${route.path}`,
          changeFrequency: route.changeFrequency,
          priority: route.priority,
        }))
      : []),
    ...archivedPeriods.map((period) => ({
      url: `${base}/hall-of-fame/${period}`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
    ...users.flatMap((user) =>
      user.username
        ? [
            {
              url: `${base}/u/${encodeURIComponent(user.username)}`,
              lastModified: user.usernameChangedAt ?? user.createdAt,
              changeFrequency: "weekly" as const,
              priority: 0.5,
            },
          ]
        : [],
    ),
    ...platinums.map((platinum) => ({
      url: `${base}/platinum/${platinum.id}`,
      lastModified: platinum.platinumDate,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...gamePage.map((game) => ({
      url: `${base}${gamePath(game.gameId)}`,
      ...(game.lastModified ? { lastModified: game.lastModified } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
    ...recapPage.map((recap) => ({
      url: `${base}${recapPath(recap.username, recap.year)}`,
      lastModified: recap.lastModified,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
  ];
}
