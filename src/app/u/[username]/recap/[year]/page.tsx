import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getUserProfileByUsername } from '@/lib/data';
import { getUserRecap } from '@/lib/recap-data';
import { maxRecapYear, parseRecapYear } from '@/lib/recap';
import { canonicalUrl } from '@/lib/seo';
import { YearRecap } from '@/components/profile/year-recap';

type Props = {
  params: Promise<{ username: string; year: string }>;
};

// The recap is public and only reads PUBLISHED plates, so it does not touch
// auth(). Votes can still be retracted, so cache briefly instead of forever.
export const revalidate = 600;

// generateMetadata and the page render in the same request; cache() keeps the
// profile, recap and active-years queries to one pass.
const loadProfile = cache(getUserProfileByUsername);
const loadRecap = cache(
  async (userId: string, username: string, year: number) =>
    getUserRecap({ id: userId, username }, year),
);

function recapNotFoundMetadata(): Metadata {
  return {
    title: 'Year in Review Not Found | Platinum Showcase',
    robots: { index: false, follow: false },
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username, year: rawYear } = await params;
  const year = parseRecapYear(rawYear);
  if (year === null) return recapNotFoundMetadata();

  const profile = await loadProfile(username);
  if (!profile) return recapNotFoundMetadata();

  const recap = await loadRecap(profile.user.id, profile.user.username, year);
  if (!recap) return recapNotFoundMetadata();

  const { user } = profile;
  const { stats } = recap;
  const title = `${user.username}'s ${year} Platinum Recap | Platinum Showcase`;

  const parts: string[] = [];
  if (stats.totalPlatinums > 0) {
    parts.push(
      `${stats.totalPlatinums} platinum${stats.totalPlatinums === 1 ? '' : 's'}`,
    );
  }
  if (stats.votesReceived > 0) {
    parts.push(
      `${stats.votesReceived} vote${stats.votesReceived === 1 ? '' : 's'} received`,
    );
  }
  if (stats.podiums.length > 0) {
    parts.push(
      `${stats.podiums.length} podium finish${stats.podiums.length === 1 ? '' : 'es'}`,
    );
  }
  const description = `${user.username}'s ${year} year in review on Platinum Showcase: ${parts.join(', ')}, counted from published platinums.`;

  // Thin-content guard: only closed years with at least one published
  // platinum are indexable. The open current year and vote/podium-only years
  // stay noindex but followable.
  const shouldIndex = year < maxRecapYear() && stats.totalPlatinums > 0;

  return {
    title,
    description,
    alternates: { canonical: `/u/${user.username}/recap/${year}` },
    openGraph: {
      type: 'website',
      title,
      description,
      url: canonicalUrl(`/u/${user.username}/recap/${year}`),
    },
    robots: { index: shouldIndex, follow: true },
  };
}

export default async function UserRecapPage({ params }: Props) {
  const { username, year: rawYear } = await params;
  const year = parseRecapYear(rawYear);
  if (year === null) notFound();

  const profile = await loadProfile(username);
  if (!profile) notFound();

  const recap = await loadRecap(
    profile.user.id,
    profile.user.username,
    year,
  );
  if (!recap) notFound();

  return (
    <YearRecap
      username={profile.user.username}
      user={profile.user}
      data={recap}
    />
  );
}
