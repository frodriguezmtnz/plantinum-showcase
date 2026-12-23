'use client';

import type { ComponentProps, MouseEvent } from 'react';
import { KOFI_URL } from '@/lib/site';

type UmamiTracker = {
  track: (event: string, data?: Record<string, string | number | boolean>) => void;
};

declare global {
  interface Window {
    umami?: UmamiTracker;
  }
}

export type KoFiPlacement = 'pricing' | 'footer';

/**
 * Umami custom event for tip-jar clicks. Never throws: analytics must not
 * block the external navigation. The event shows up in Umami automatically
 * (no dashboard setup needed) as `ko-fi-click` with the `placement` property.
 */
export function trackKoFiClick(placement: KoFiPlacement): void {
  try {
    window.umami?.track('ko-fi-click', { placement });
  } catch {
    // Analytics is best-effort; ignore blockers and script failures.
  }
}

type KoFiLinkProps = Omit<ComponentProps<'a'>, 'href' | 'target' | 'rel'> & {
  placement: KoFiPlacement;
};

/** External link to the Ko-fi tip jar that reports its click to Umami. */
export function KoFiLink({ placement, onClick, children, ...props }: KoFiLinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    trackKoFiClick(placement);
  };

  return (
    <a
      href={KOFI_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      {...props}
    >
      {children}
    </a>
  );
}
