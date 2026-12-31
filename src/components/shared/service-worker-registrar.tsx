'use client';

import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Registers the hand-written service worker (`/sw.js`) in production only and
 * surfaces a "new version ready" banner when a deploy leaves a worker waiting.
 * Skipped in dev so Turbopack HMR and the dev e2e suite never fight a cache.
 */
export function ServiceWorkerRegistrar() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  // Only an update the user asked for reloads the page: the first install also
  // fires `controllerchange` (clients.claim), and reloading then would wipe
  // whatever the visitor is doing (e.g. a half-filled sign-in form).
  const reloadApproved = useRef(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    let cancelled = false;

    const onControllerChange = () => {
      if (reloadApproved.current) {
        window.location.reload();
        return;
      }
      // Another tab activated the waiting worker: the banner is now stale.
      setWaitingWorker(null);
    };

    const checkWaiting = (registration: ServiceWorkerRegistration) => {
      if (cancelled) return;
      // A waiting worker only means "update ready" on a page that is already
      // controlled; the very first install activates straight away.
      if (registration.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(registration.waiting);
      }
    };

    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        });
        checkWaiting(registration);
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed') checkWaiting(registration);
          });
        });
      } catch (error) {
        console.warn('[pwa] service worker registration failed', error);
      }
    };

    // Coming back to the app is a good moment to look for a newer deploy.
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.serviceWorker
        .getRegistration('/')
        .then((registration) => registration?.update().catch(() => undefined))
        .catch(() => undefined);
    };

    navigator.serviceWorker.addEventListener(
      'controllerchange',
      onControllerChange,
    );
    document.addEventListener('visibilitychange', onVisibility);

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        onControllerChange,
      );
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('load', register);
    };
  }, []);

  if (!waitingWorker) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-[80] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-border bg-background/95 p-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:inset-x-auto sm:left-1/2 sm:w-full sm:-translate-x-1/2"
    >
      <p className="text-sm font-medium">
        A new version of Platinum Showcase is ready.
      </p>
      <Button
        type="button"
        size="sm"
        onClick={() => {
          reloadApproved.current = true;
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        }}
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        Reload
      </Button>
    </div>
  );
}
