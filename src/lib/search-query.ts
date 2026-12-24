/** Upper bound for gallery search text, shared by Explore and profile lists. */
export const MAX_GALLERY_SEARCH_LENGTH = 80;

/**
 * Server Action arguments arrive as client-controlled JSON: ignore non-strings
 * and clamp the query so a huge payload cannot reach Prisma's `contains` query.
 */
export function sanitizeSearchQuery(value: unknown): string {
  return typeof value === 'string'
    ? value.trim().slice(0, MAX_GALLERY_SEARCH_LENGTH)
    : '';
}
