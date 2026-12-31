import type {NextConfig} from 'next';
import {withSentryConfig} from '@sentry/nextjs/config';

// React/Turbopack rely on eval() for dev-only debugging features (stack
// reconstruction, HMR). Production never uses it.
//
// The Content-Security-Policy is issued by src/proxy.ts (nonce-based in
// production) — do not add a static CSP here again: browsers enforce every
// CSP header they receive, and a static copy would still allow inline
// scripts.

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  },
  {
    // Vercel does not inject HSTS on custom domains; without it a first
    // visit (or a MITM) can be downgraded to http. One year with
    // includeSubDomains; skip preload until the domain posture is audited.
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  },
];

const nextConfig: NextConfig = {
  // Do not advertise the framework in every response.
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.igdb.com',
        pathname: '/igdb/image/upload/**',
      },
    ],
  },
  // Keep the mailer out of the bundle: nodemailer loads optional transports and
  // is only used from server actions.
  serverExternalPackages: ['nodemailer', 'web-push'],
  // Next dev blocks HMR/fonts from a different host; quick cloudflared tunnels
  // rotate their hostname, so allow the whole family during development.
  allowedDevOrigins: ['*.trycloudflare.com'],
  experimental: {
    // Server Action bodies default to 1 MB, which a compressed screenshot can
    // easily exceed. The upload form caps the file at 4 MB client-side and the
    // action enforces the same cap server-side; 4.5 MB gives multipart
    // headroom without crossing Vercel's ~4.5 MB request-body limit.
    serverActions: {
      bodySizeLimit: '4500kb',
    },
  },
  async rewrites() {
    return [
      // generateSitemaps does not emit an index at /sitemap.xml.
      { source: '/sitemap.xml', destination: '/api/sitemap-index' },
    ];
  },
  async headers() {
    return [
      {
        // Public assets are unversioned, so keep a moderate TTL instead of
        // immutable: repeat visits skip revalidation but a brand swap still
        // propagates without a deploy-specific cache bust.
        source: '/assets/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=604800, stale-while-revalidate=86400',
          },
        ],
      },
      {
        // The service worker must always revalidate so a new deploy is picked up
        // without waiting for an HTTP cache entry to expire.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/offline.html',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;

// Sentry's build integration is optional: without an auth token the source
// map upload/injection steps are skipped so local builds and CI stay green
// with no Sentry secrets configured. The runtime SDK is a no-op without a DSN.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: sentryAuthToken,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  telemetry: false,
  sourcemaps: sentryAuthToken ? undefined : {upload: false, injectDebugIds: false},
});

    