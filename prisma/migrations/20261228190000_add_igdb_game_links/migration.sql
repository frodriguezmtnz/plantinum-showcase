-- Link plates to IGDB as an optional canonical source (RAWG gameId stays).
ALTER TABLE "Platinum" ADD COLUMN "igdbId" INTEGER;
CREATE INDEX "Platinum_igdbId_idx" ON "Platinum"("igdbId");

-- Local cache of IGDB game metadata (slug, name, cover art).
CREATE TABLE "IgdbGame" (
    "id" INTEGER NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "coverImageId" TEXT,
    "backdropImageId" TEXT,
    "firstReleaseDate" TIMESTAMP(3),
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IgdbGame_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IgdbGame_slug_key" ON "IgdbGame"("slug");

-- Old slugs kept so shared /games/<slug> links keep resolving (301).
CREATE TABLE "IgdbSlugAlias" (
    "oldSlug" TEXT NOT NULL,
    "igdbId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IgdbSlugAlias_pkey" PRIMARY KEY ("oldSlug")
);
CREATE INDEX "IgdbSlugAlias_igdbId_idx" ON "IgdbSlugAlias"("igdbId");
