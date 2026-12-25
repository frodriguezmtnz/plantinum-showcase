import { redirect } from 'next/navigation';
import { getFollowingFeedPage, getMostVotedPlatinums, getPlatinumsPage } from '@/lib/data';
import { auth } from '@/auth';
import { ExploreClient } from '@/components/explore/explore-client';
import { MonthlyRace } from '@/components/explore/monthly-race';
import { HunterDiscovery } from '@/components/explore/hunter-discovery';
import { PrismGallerySection } from '@/components/prism-gallery/loader';
import { PRISM_PRESETS } from '@/components/prism-gallery/presets';
import { parseGalleryView, type GalleryView } from '@/lib/gallery-view';
import { Button } from '@/components/ui/button';

export const metadata = {
  title: 'Explore Gallery | Platinum Showcase',
  alternates: { canonical: '/explore' },
};

type Props = {
  searchParams: Promise<{
    q?: string;
    platform?: string;
    sort?: string;
    source?: string;
    view?: string;
  }>;
};

export default async function ExplorePage({ searchParams }: Props) {
  const {
    q = '',
    platform = 'all',
    sort = 'recent',
    source: rawSource,
    view: rawView,
  } = await searchParams;
  const source = rawSource === 'following' ? 'following' : 'all';
  const view: GalleryView = parseGalleryView(rawView);
  const session = await auth();
  const userId = session?.user?.id;

  // The follow feed is per-account; send anonymous visitors to sign in first.
  if (source === 'following' && !userId) {
    redirect('/login?callbackUrl=/explore%3Fsource%3Dfollowing');
  }

  const { items, hasMore } =
    source === 'following'
      ? await getFollowingFeedPage({
          q,
          platform,
          sort,
          followerId: userId!,
          currentUserId: userId,
        })
      : await getPlatinumsPage({
          q,
          platform,
          sort,
          currentUserId: userId,
        });

  const featured = await getMostVotedPlatinums(6, [], userId);
  const featuredWall = featured.map((plate) => ({
    id: plate.id,
    image: plate.imageUrl,
    alt: `Platinum screenshot for ${plate.gameName}`,
  }));

  return (
    <section className="container py-8 md:py-12">
      <div className="text-center mb-8">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight font-headline text-balance">Explore the Gallery</h1>
        <p className="mt-3 text-lg text-muted-foreground max-w-3xl mx-auto">
          Browse every platinum screenshot shared by the community. Use the filters to find exactly what
          you&apos;re looking for.
        </p>
      </div>

      {featuredWall.length >= 2 && (
        <div className="mb-8">
          <PrismGallerySection
            items={featuredWall}
            label="Featured plates"
            params={PRISM_PRESETS.explore.params}
            aspectRatio={PRISM_PRESETS.explore.aspectRatio}
            sizes={PRISM_PRESETS.explore.sizes}
            className={PRISM_PRESETS.explore.className}
            animateInitial={PRISM_PRESETS.explore.animateInitial}
            clipToViewport={PRISM_PRESETS.explore.clipToViewport}
            autoplay={PRISM_PRESETS.explore.autoplay}
            fov={PRISM_PRESETS.explore.fov}
          />
          <div className="mt-6 flex justify-center">
            <Button asChild variant="outline" size="lg">
              <a href="#gallery-board">Explore more</a>
            </Button>
          </div>
        </div>
      )}

      <div className="mb-8">
        <MonthlyRace />
      </div>

      {userId && <HunterDiscovery viewerId={userId} />}

      <div id="gallery-board" className="scroll-mt-28">
      <ExploreClient
        initialItems={items}
        initialHasMore={hasMore}
        q={q}
        platform={platform}
        sort={sort}
        source={source}
        view={view}
        isSignedIn={Boolean(userId)}
      />
      </div>
    </section>
  );
}
