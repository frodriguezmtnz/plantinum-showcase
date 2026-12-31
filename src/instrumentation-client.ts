import * as Sentry from '@sentry/nextjs';
import { isSentryEnabled } from '@/lib/sentry-filters';

// Errors only: no tracing, replay, feedback or logs. Without a DSN (or outside
// production) the SDK is initialised disabled so every capture call is a safe
// no-op. From @sentry/nextjs v11 onwards privacy is controlled per category
// instead of `sendDefaultPii`.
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

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
