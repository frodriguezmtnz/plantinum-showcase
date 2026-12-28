import { prisma } from '@/lib/prisma';
import { toUserView } from '@/lib/data';
import { linkedGameKey } from '@/lib/game-ref';
import {
  suggestionReason,
  suggestionScore,
  type CandidateSignals,
  type HunterSuggestion,
  type MutualHunter,
} from '@/lib/hunter-discovery-core';

const USER_VIEW_SELECT = { id: true, username: true, image: true } as const;

/**
 * Hunters in the viewer's own circle: both follow each other. Ordered by the
 * newest edge the viewer created so fresh friendships surface first.
 */
export async function getMutualHunters(
  viewerId: string,
  limit = 8,
): Promise<MutualHunter[]> {
  if (!viewerId || limit <= 0) return [];

  const [followingEdges, followerEdges] = await Promise.all([
    prisma.follow.findMany({
      where: { followerId: viewerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { followingId: true },
    }),
    prisma.follow.findMany({
      where: { followingId: viewerId },
      select: { followerId: true },
    }),
  ]);

  const followsViewer = new Set(followerEdges.map((edge) => edge.followerId));
  const mutualIds = followingEdges
    .map((edge) => edge.followingId)
    .filter((id) => followsViewer.has(id))
    .slice(0, limit * 2);
  if (mutualIds.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: mutualIds }, username: { not: null } },
    select: USER_VIEW_SELECT,
  });
  const byId = new Map(users.map((user) => [user.id, toUserView(user)]));

  return mutualIds
    .flatMap((id) => {
      const user = byId.get(id);
      return user
        ? [{ id: user.id, username: user.username, avatarUrl: user.avatarUrl }]
        : [];
    })
    .slice(0, limit);
}

/**
 * "Hunters you may know". Suggestions combine explicit signals, in order:
 *   1. They already follow you (easy follow-back).
 *   2. Followed by hunters you follow (friends of friends).
 *   3. You both platinumed the same published games (IGDB or RAWG game link).
 *   4. Active hunters with published votes as a cold-start fallback.
 * Already-followed hunters and the viewer are never suggested.
 */
export async function getHunterSuggestions(
  viewerId: string,
  limit = 6,
): Promise<HunterSuggestion[]> {
  if (!viewerId || limit <= 0) return [];

  const [followingEdges, followerEdges, myGames] = await Promise.all([
    prisma.follow.findMany({
      where: { followerId: viewerId },
      select: {
        followingId: true,
        following: { select: { username: true } },
      },
    }),
    prisma.follow.findMany({
      where: { followingId: viewerId },
      select: { followerId: true },
    }),
    prisma.platinum.findMany({
      where: {
        userId: viewerId,
        moderationStatus: 'PUBLISHED',
        OR: [{ igdbId: { not: null } }, { gameId: { not: null } }],
      },
      select: { igdbId: true, gameId: true },
    }),
  ]);

  const followingIds = followingEdges.map((edge) => edge.followingId);
  const followed = new Set(followingIds);
  const excluded = [viewerId, ...followingIds];
  const connectorNameById = new Map(
    followingEdges.map((edge) => [edge.followingId, edge.following.username]),
  );
  const myIgdbIds = [
    ...new Set(
      myGames
        .map((game) => game.igdbId)
        .filter((id): id is number => id !== null),
    ),
  ];
  const myRawgIds = [
    ...new Set(
      myGames
        .filter((game) => game.igdbId === null)
        .map((game) => game.gameId)
        .filter((id): id is number => id !== null),
    ),
  ];
  const sharedWhere = [
    ...(myIgdbIds.length > 0 ? [{ igdbId: { in: myIgdbIds } }] : []),
    ...(myRawgIds.length > 0
      ? [{ gameId: { in: myRawgIds }, igdbId: null }]
      : []),
  ];

  const [fofEdges, sharedRows, popularRows] = await Promise.all([
    followingIds.length > 0
      ? prisma.follow.findMany({
          where: {
            followerId: { in: followingIds },
            followingId: { notIn: excluded },
          },
          select: { followerId: true, followingId: true },
        })
      : Promise.resolve([]),
    sharedWhere.length > 0
      ? prisma.platinum.findMany({
          where: {
            moderationStatus: 'PUBLISHED',
            OR: sharedWhere,
            userId: { notIn: excluded },
            user: { username: { not: null } },
          },
          select: {
            userId: true,
            igdbId: true,
            gameId: true,
            gameName: true,
          },
          orderBy: [{ votes: 'desc' }, { platinumDate: 'desc' }],
        })
      : Promise.resolve([]),
    prisma.platinum.findMany({
      where: {
        moderationStatus: 'PUBLISHED',
        userId: { notIn: excluded },
        user: { username: { not: null } },
      },
      orderBy: [{ votes: 'desc' }, { id: 'desc' }],
      select: { userId: true, votes: true },
      take: 300,
    }),
  ]);

  // Friends of friends: remember who connects each candidate.
  const connectorsByUser = new Map<string, Set<string>>();
  for (const edge of fofEdges) {
    const name = connectorNameById.get(edge.followerId);
    if (!name) continue;
    const set = connectorsByUser.get(edge.followingId) ?? new Set<string>();
    set.add(name);
    connectorsByUser.set(edge.followingId, set);
  }

  // Shared published games, de-duplicated per hunter by canonical game key
  // (IGDB id wins over RAWG id, matching the game pages).
  const sharedGamesByUser = new Map<string, Map<string, string>>();
  for (const row of sharedRows) {
    const key = linkedGameKey(row);
    if (key === null) continue;
    const games = sharedGamesByUser.get(row.userId) ?? new Map<string, string>();
    if (!games.has(key)) games.set(key, row.gameName);
    sharedGamesByUser.set(row.userId, games);
  }

  // Hunters who already follow the viewer and are not followed back yet.
  const followsYouIds = new Set(
    followerEdges
      .map((edge) => edge.followerId)
      .filter((id) => id !== viewerId && !followed.has(id)),
  );

  // Popularity fallback: aggregate the most-voted published plates by hunter.
  const votesByUser = new Map<string, number>();
  for (const row of popularRows) {
    votesByUser.set(row.userId, (votesByUser.get(row.userId) ?? 0) + row.votes);
  }
  const popularIds = [...votesByUser.entries()]
    .sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )
    .slice(0, 24)
    .map(([id]) => id);

  const candidateIds = new Set<string>([
    ...connectorsByUser.keys(),
    ...sharedGamesByUser.keys(),
    ...followsYouIds,
    ...popularIds,
  ]);
  for (const id of excluded) candidateIds.delete(id);
  if (candidateIds.size === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: [...candidateIds] }, username: { not: null } },
    select: USER_VIEW_SELECT,
  });

  const scored = users.map((record) => {
    const view = toUserView(record);
    const signals: CandidateSignals = {
      followsYou: followsYouIds.has(record.id),
      connectorUsernames: [...(connectorsByUser.get(record.id) ?? [])],
      sharedGames: [...(sharedGamesByUser.get(record.id)?.values() ?? [])],
      votes: votesByUser.get(record.id) ?? 0,
    };
    return {
      view,
      signals,
      score: suggestionScore(signals),
      reason: suggestionReason(signals),
    };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.signals.votes - a.signals.votes ||
      a.view.username.localeCompare(b.view.username),
  );

  return scored.slice(0, limit).map(({ view, signals, reason }) => ({
    id: view.id,
    username: view.username,
    avatarUrl: view.avatarUrl,
    followsYou: signals.followsYou,
    reason,
  }));
}
