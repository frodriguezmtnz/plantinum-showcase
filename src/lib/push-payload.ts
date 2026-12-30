import type { NotificationKind } from '@/generated/prisma/enums';

/**
 * Notice kinds that deserve a browser push. Moderator queue kinds (appeals,
 * reports, flags) stay in-app + Telegram so the push channel is not noisy.
 */
export const OWNER_PUSH_KINDS = [
  'PLATE_HIDDEN',
  'PLATE_UNDER_REVIEW',
  'APPEAL_RESOLVED',
  'NEW_FOLLOWER',
  'FOLLOWED_PLATE',
] as const satisfies readonly NotificationKind[];

export type OwnerPushKind = (typeof OWNER_PUSH_KINDS)[number];

const OWNER_PUSH_KIND_SET: ReadonlySet<string> = new Set(OWNER_PUSH_KINDS);

export function isPushKind(kind: NotificationKind | string): kind is OwnerPushKind {
  return OWNER_PUSH_KIND_SET.has(kind);
}

export interface PushNotice {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
  platinumId?: string | null;
}

export interface PushPayload {
  title: string;
  body?: string;
  url: string;
  tag: string;
}

/** Where tapping the notification lands. */
export function pushUrlForNotice(
  notice: Pick<PushNotice, 'linkUrl' | 'platinumId'>,
): string {
  const link = notice.linkUrl?.trim();
  if (link) return link.startsWith('/') ? link : `/${link}`;
  if (notice.platinumId) return `/platinum/${notice.platinumId}`;
  return '/notifications';
}

/** Collapse tag: same kind pointing at the same target replaces the old toast. */
export function pushTagForNotice(
  notice: Pick<PushNotice, 'kind' | 'linkUrl' | 'platinumId'>,
): string {
  const tag = `${notice.kind}:${pushUrlForNotice(notice)}`;
  return tag.length > 64 ? tag.slice(0, 64) : tag;
}

export function buildPushPayload(notice: PushNotice): PushPayload {
  const body = notice.body?.trim();
  return {
    title: notice.title,
    ...(body ? { body } : {}),
    url: pushUrlForNotice(notice),
    tag: pushTagForNotice(notice),
  };
}
