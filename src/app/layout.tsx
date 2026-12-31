
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { headers } from 'next/headers';
import { Toaster } from '@/components/ui/toaster';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { SiteChrome } from '@/components/layout/site-chrome';
import { JsonLd } from '@/components/shared/json-ld';
import { ServiceWorkerRegistrar } from '@/components/shared/service-worker-registrar';
import { AppBadgeSync } from '@/components/shared/app-badge-sync';
import { OfflineIndicator } from '@/components/shared/offline-indicator';
import { AppBootOverlay } from '@/components/shared/app-boot-overlay';
import { SessionRefresh } from '@/components/shared/session-refresh';
import { cn } from '@/lib/utils';
import { getSiteUrl } from '@/lib/site';
import { SessionProvider } from 'next-auth/react';
import { ThemeProvider } from 'next-themes';
import { Mulish } from 'next/font/google';

const APP_NAME = "Platinum Showcase";
// Installed-app label (manifest short_name + iOS home-screen title). The web
// SEO titles keep using APP_NAME.
const APP_PWA_NAME = "MyPlatinumShowcase";
const APP_DESCRIPTION = "Showcase your PlayStation platinum trophies and climb the leaderboards.";

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: APP_NAME,
  url: getSiteUrl(),
  description: APP_DESCRIPTION,
  inLanguage: 'en',
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: `${getSiteUrl()}/explore?q={search_term_string}`,
    },
    'query-input': 'required name=search_term_string',
  },
};

const fontBody = Mulish({
  subsets: ['latin'],
  weight: ['300', '400', '600', '700', '800'],
  variable: '--font-body',
});

// One family, three registers: the browse screen's voice is weight and
// tracking, not a second face. --font-headline aliases --font-body in @theme.

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: 'Platinum Showcase',
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_PWA_NAME,
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: APP_NAME,
    description: APP_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: APP_NAME,
    description: APP_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#101923' },
  ],
};


export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The per-request CSP nonce issued by src/proxy.ts: next-themes uses
  // it on its anti-FOUC inline script so the production CSP (which no longer
  // allows inline scripts) keeps executing it.
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html lang="en" className={cn(fontBody.variable)} suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        {process.env.NODE_ENV === 'production' && (
          <script
            defer
            src="https://cloud.umami.is/script.js"
            data-website-id="7c331103-a9a1-494d-b223-bfea8a9f4f67"
            nonce={nonce}
          />
        )}
      </head>
      <body className={cn(
        "min-h-screen font-body antialiased",
      )}>
        <JsonLd data={websiteJsonLd} />
        <AppBootOverlay />
        <SessionProvider>
          <SessionRefresh />
          <ServiceWorkerRegistrar />
          <AppBadgeSync />
          <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
            <div className="sky-field" aria-hidden />
            <SiteChrome header={<Header />} footer={<Footer />}>
              {children}
            </SiteChrome>
            <OfflineIndicator />
            <Toaster />
          </ThemeProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
