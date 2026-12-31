type BadgeNavigator = Navigator & {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/**
 * Mirrors the unread notification count on the installed app's home-screen
 * icon (Badging API, Chromium/Android). Unsupported browsers are a no-op.
 */
export function syncAppBadge(count: number): void {
  if (typeof navigator === 'undefined') return;
  const badge = navigator as BadgeNavigator;
  try {
    if (count > 0) {
      if (typeof badge.setAppBadge === 'function') {
        void badge.setAppBadge(count).catch(() => undefined);
      }
      return;
    }
    if (typeof badge.clearAppBadge === 'function') {
      void badge.clearAppBadge().catch(() => undefined);
    }
  } catch {
    // Badging API is optional: never let it break the bell.
  }
}
