import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { getArchivedPeriods } from "@/lib/history";
import { getSiteUrl } from "@/lib/site";

export const revalidate = 3600;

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

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();

  const platinums = await prisma.platinum.findMany({
    // Only plates the public can actually open: non-published ones 404 for
    // everyone but their owner or a moderator, and they are noindex.
    where: { moderationStatus: "PUBLISHED" },
    select: { id: true, platinumDate: true },
    orderBy: { platinumDate: "desc" },
    take: 5000,
  });

  // Only profiles with at least one public plate: accounts with nothing to show
  // are thin/empty pages for search engines.
  const [users, archivedPeriods] = await Promise.all([
    prisma.user.findMany({
      where: {
        username: { not: null },
        platinums: { some: { moderationStatus: "PUBLISHED" } },
      },
      select: { username: true, createdAt: true, usernameChangedAt: true },
      orderBy: { createdAt: "desc" },
      take: 5000,
    }),
    getArchivedPeriods(),
  ]);

  return [
    ...staticRoutes.map((route) => ({
      url: `${base}${route.path}`,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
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
  ];
}
