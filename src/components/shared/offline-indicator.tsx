'use client';

import { useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';

function subscribe(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getSnapshot() {
  return navigator.onLine;
}

// The server cannot know connectivity; assume online until the client says
// otherwise so hydration never mismatches.
function getServerSnapshot() {
  return true;
}

/**
 * Thin banner while the device has no connection. Saved public pages served by
 * the service worker stay readable; anything that needs the network will fail.
 */
export function OfflineIndicator() {
  const online = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[90] border-b border-border bg-foreground text-background shadow-md"
    >
      <div
        className="mx-auto flex max-w-xl items-center justify-center gap-2 px-4 pb-2 text-center text-xs font-semibold"
        style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
        You&apos;re offline. Saved pages stay readable; new actions need a
        connection.
      </div>
    </div>
  );
}
