'use client';

import { useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};

/**
 * True only after hydration on the client. Lets client-only widgets render
 * nothing on the server without calling setState from an effect.
 */
export function useClientMounted(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
