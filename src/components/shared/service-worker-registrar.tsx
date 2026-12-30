'use client';

import { useEffect } from 'react';

/**
 * Registers the hand-written service worker (`/sw.js`) in production only.
 * Skipped in dev so Turbopack HMR and the dev e2e suite never fight a cache.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch((error) => {
          console.warn('[pwa] service worker registration failed', error);
        });
    };

    if (document.readyState === 'complete') {
      register();
      return;
    }
    window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
