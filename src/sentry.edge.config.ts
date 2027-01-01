import * as Sentry from '@sentry/nextjs';
import { isClientAbortError, isSentryEnabled } from '@/lib/sentry-filters';

// Edge runtime routes do not load sentry.server.config.ts, so they need their
// own init with the same privacy-safe, errors-only settings. The proxy runs on
// Node.js (Next 16), so it uses sentry.server.config.ts instead.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: isSentryEnabled(dsn, {
    nodeEnv: process.env.NODE_ENV,
    forceEnable: process.env.NEXT_PUBLIC_SENTRY_FORCE_ENABLE,
  }),
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  release: process.env.VERCEL_GIT_COMMIT_SHA,
  tracesSampleRate: 0,
  debug: false,
  beforeSend(event, hint) {
    return isClientAbortError(hint.originalException) ? null : event;
  },
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
});
