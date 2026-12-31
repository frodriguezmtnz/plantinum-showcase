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

// Legacy numeric game pages (`/games/3498`) redirect to their IGDB slug once
// every published plate was migrated. Resolved before rendering so the
// response is a real 308 (a redirect thrown inside the streamed page would
// only become a client-side meta refresh).
const LEGACY_GAME_PATH = /^\/games\/(\d+)\/?$/;

// Anonymous public pages the service worker may keep as an offline read-only
// copy. Signed-in responses (session cookie present) are never marked.
const PUBLIC_PWA_PAGE_PREFIXES = ['/', '/explore', '/hall-of-fame', '/games'];

function isPublicPwaPage(pathname: string): boolean {
  return PUBLIC_PWA_PAGE_PREFIXES.some((prefix) =>
    prefix === '/'
      ? pathname === '/'
      : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((cookie) =>
      /^(?:__Secure-|__Host-)?authjs\.session-token(?:\.\d+)?$/.test(cookie.name),
    );
}

async function legacyGameRedirect(request: NextRequest): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const match = LEGACY_GAME_PATH.exec(request.nextUrl.pathname);
  if (!match) return null;
  try {
    const lookup = await fetch(
      new URL(`/api/games/legacy-redirect/${match[1]}`, request.url),
      {
        headers: { accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!lookup.ok) return null;
    const payload = (await lookup.json()) as { slug?: unknown };
    if (typeof payload.slug !== "string" || payload.slug.length === 0) {
      return null;
    }
    const target = request.nextUrl.clone();
    target.pathname = `/games/${payload.slug}`;
    return NextResponse.redirect(target, 308);
  } catch {
    // Lookup failed: fall through and let the page resolve normally.
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const redirect = await legacyGameRedirect(request);
  if (redirect) return redirect;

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

  // Tells the service worker this navigation is an anonymous, read-only page
  // it can cache for offline reading (network-first while online).
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    !hasSessionCookie(request) &&
    isPublicPwaPage(request.nextUrl.pathname)
  ) {
    response.headers.set("X-PWA-Page", "public");
  }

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
