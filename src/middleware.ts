import { NextRequest, NextResponse } from "next/server";

// Content-Security-Policy with a per-request nonce.
//
// In production the policy drops `'unsafe-inline'` for scripts: Next.js reads
// the nonce from the REQUEST's CSP header and applies it to every script it
// renders (bootstrap, chunks, inline flight data), while `'strict-dynamic'`
// lets those nonce'd scripts load their own dependencies. Any injected inline
// script (HTML injection, dependency bug) therefore no longer executes.
//
// Dev keeps the previous looser policy: Turbopack/React devtools rely on
// inline scripts and eval.
//
// The static CSP that used to live in next.config.ts is gone on purpose:
// two CSP headers would both be enforced by browsers, and the static one
// still carried 'unsafe-inline'.
const isDev = process.env.NODE_ENV !== "production";

export function middleware(request: NextRequest) {
  const nonce = crypto.randomUUID().replace(/-/g, "");

  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`;

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "worker-src 'self' blob:",
    // Tailwind (and GSAP) inject inline styles; styles are not an XSS
    // execution vector the way scripts are, so 'unsafe-inline' stays.
    "style-src 'self' 'unsafe-inline'",
    // IGDB cover art/backdrops are served straight from images.igdb.com
    // (allowed by IGDB's terms; no local copy needed).
    "img-src 'self' data: blob: https://images.igdb.com",
    "font-src 'self' data:",
    // Umami Cloud (cookieless analytics): the tracker is served from
    // cloud.umami.is but posts its beacon to gateway.umami.is.
    // Sentry EU ingest: the project is created in the EU region (GDPR), so
    // browser errors are sent to *.ingest.de.sentry.io (US would be *.ingest.sentry.io).
    "connect-src 'self' https://cloud.umami.is https://gateway.umami.is https://*.ingest.de.sentry.io",
    "object-src 'none'",
    "frame-src 'none'",
    "manifest-src 'self'",
    "media-src 'self'",
    // Aligned with X-Frame-Options: DENY (next.config.ts): nothing may embed
    // this site, not even itself.
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  // Next.js propagates the nonce to the scripts it renders by reading the
  // CSP of the REQUEST; x-nonce is exposed for server components that need it.
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

// Static assets and API routes carry no HTML document to protect, and a
// per-request nonce in their headers would stop shared caches from reusing
// them. Security headers from next.config.ts still apply to every route.
export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.json|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff2?|css|js|map|txt|xml)$).*)",
  ],
};
