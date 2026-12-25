-- Performance indexes: image lookups by content hash and the monthly upload
-- quota count by owner + creation date.
CREATE INDEX "Platinum_hash_idx" ON "Platinum"("hash");
CREATE INDEX "Platinum_userId_createdAt_idx" ON "Platinum"("userId", "createdAt");
