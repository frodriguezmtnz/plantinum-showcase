'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { syncAppBadge } from '@/lib/app-badge';

/**
 * Clears the home-screen badge on sign-out; the visible bell owns setting the
 * count while a session is active.
 */
export function AppBadgeSync() {
  const { status } = useSession();

  useEffect(() => {
    if (status === 'unauthenticated') syncAppBadge(0);
  }, [status]);

  return null;
}
