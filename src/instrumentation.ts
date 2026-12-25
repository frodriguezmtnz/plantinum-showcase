/**
 * Next.js instrumentation hook. Runs once when the server boots.
 *
 * Sentry is initialised here for the active runtime (Node.js or Edge), and
 * `onRequestError` forwards Server Component, route handler and Server Action
 * errors to it. Both are no-ops when NEXT_PUBLIC_SENTRY_DSN is not set.
 *
 * On the Node.js runtime it also starts the Telegram long-polling loop so the
 * inline moderation buttons work in local dev without a public webhook URL.
 * Gated behind TELEGRAM_POLLING=true; production uses the webhook at
 * /api/telegram instead.
 */
import * as Sentry from '@sentry/nextjs';

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
    const { startTelegramPolling } = await import('@/lib/telegram-polling');
    startTelegramPolling();
    return;
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config');
  }
}

export const onRequestError = Sentry.captureRequestError;
