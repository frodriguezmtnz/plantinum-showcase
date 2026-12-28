'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2, X } from 'lucide-react';

interface GamesFiltersProps {
  q: string;
  platform: string;
  sort: string;
}

export function GamesFilters({ q, platform, sort }: GamesFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  const [searchQuery, setSearchQuery] = useState(q);
  const [platformFilter, setPlatformFilter] = useState(platform);
  const [sortOrder, setSortOrder] = useState(sort);

  // Re-sync the controls when the server navigation lands (back/forward,
  // "Clear filters" link, etc).
  const serverKey = `${q}|${platform}|${sort}`;
  const [syncedKey, setSyncedKey] = useState(serverKey);
  if (syncedKey !== serverKey) {
    setSyncedKey(serverKey);
    setSearchQuery(q);
    setPlatformFilter(platform);
    setSortOrder(sort);
  }

  const updateUrl = useCallback(
    (next: { q?: string; platform?: string; sort?: string }) => {
      const nextQ = next.q ?? searchQuery;
      const nextPlatform = next.platform ?? platformFilter;
      const nextSort = next.sort ?? sortOrder;

      // Any filter change resets pagination to the first page.
      const params = new URLSearchParams();
      if (nextQ.trim()) params.set('q', nextQ.trim());
      if (nextPlatform && nextPlatform !== 'all') {
        params.set('platform', nextPlatform);
      }
      if (nextSort && nextSort !== 'plates') params.set('sort', nextSort);

      const query = params.toString();
      startTransition(() => {
        router.replace(query ? `${pathname}?${query}` : pathname, {
          scroll: false,
        });
      });
    },
    [pathname, router, searchQuery, platformFilter, sortOrder],
  );

  useEffect(() => {
    if (searchQuery === q) return;
    const handle = setTimeout(() => updateUrl({ q: searchQuery }), 350);
    return () => clearTimeout(handle);
  }, [searchQuery, q, updateUrl]);

  return (
    <Card className="panel mb-8 rounded-2xl p-4">
      <div className="flex flex-col justify-center gap-4 sm:flex-row sm:flex-wrap">
        <div className="flex min-w-[180px] flex-1 items-center gap-2">
          <label
            htmlFor="games-q"
            className="whitespace-nowrap text-sm font-medium sr-only sm:not-sr-only"
          >
            Game:
          </label>
          <div className="relative flex-1">
            <Input
              id="games-q"
              type="search"
              placeholder="Search games..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className={searchQuery || isPending ? 'w-full pr-9' : 'w-full'}
            />
            {isPending && !searchQuery ? (
              <span className="absolute right-0 top-0 flex h-9 w-9 items-center justify-center text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              </span>
            ) : null}
            {searchQuery ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-9 w-9 text-muted-foreground"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X className="h-4 w-4" aria-hidden />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex min-w-[180px] flex-1 items-center gap-2">
          <label
            htmlFor="games-platform"
            className="whitespace-nowrap text-sm font-medium sr-only sm:not-sr-only"
          >
            Platform:
          </label>
          <Select
            value={platformFilter}
            onValueChange={(value) => {
              setPlatformFilter(value);
              updateUrl({ platform: value });
            }}
          >
            <SelectTrigger id="games-platform" className="w-full">
              <SelectValue placeholder="Filter by platform" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All platforms</SelectItem>
              <SelectItem value="PS5">PlayStation 5</SelectItem>
              <SelectItem value="PS4">PlayStation 4</SelectItem>
              <SelectItem value="PS3">PlayStation 3</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-[180px] flex-1 items-center gap-2">
          <label
            htmlFor="games-sort"
            className="shrink-0 whitespace-nowrap text-sm font-medium sr-only sm:not-sr-only"
          >
            Sort by:
          </label>
          <Select
            value={sortOrder}
            onValueChange={(value) => {
              setSortOrder(value);
              updateUrl({ sort: value });
            }}
          >
            <SelectTrigger id="games-sort" className="w-full">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="plates">Most platinums</SelectItem>
              <SelectItem value="votes">Most voted</SelectItem>
              <SelectItem value="hunters">Most trophy hunters</SelectItem>
              <SelectItem value="recent">Recently active</SelectItem>
              <SelectItem value="name">Name (A–Z)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </Card>
  );
}
