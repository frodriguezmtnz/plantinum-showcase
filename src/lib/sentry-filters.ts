/**
 * Noise filters for Sentry.
 *
 * The project runs on the free Developer plan (5,000 errors/month), so events
 * that are known not to be application bugs should never leave the process:
 * client disconnects surface as `Error: aborted` (ECONNRESET) through both the
 * console and Next's `onRequestError` hook, but there is nothing to fix.
 */

/**
 * True for the error Node's HTTP server raises when the client closes the
 * connection mid-request (reload, cancelled navigation, closed tab).
 * Duck-typed instead of `instanceof Error` so cross-realm errors also match.
 */
export function isClientAbortError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { message, code } = error as { message?: unknown; code?: unknown };
  return (
    message === "aborted" && (code === undefined || code === "ECONNRESET")
  );
}

/**
 * Sentry only reports from production builds: local `next dev` was polluting
 * the project with dev-server noise (HMR logs, transient compile warnings,
 * aborted requests). Set NEXT_PUBLIC_SENTRY_FORCE_ENABLE=1 to verify the SDK
 * locally on purpose.
 */
export function isSentryEnabled(
  dsn: string | undefined,
  options: { nodeEnv?: string; forceEnable?: string } = {},
): boolean {
  if (!dsn?.trim()) return false;
  if ((options.nodeEnv ?? process.env.NODE_ENV) === "production") return true;
  return options.forceEnable === "1";
}
