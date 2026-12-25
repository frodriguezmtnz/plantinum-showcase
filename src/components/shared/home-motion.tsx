'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * One authored motion moment for the home: a console "boot" on load (title
 * mask reveal, vote count ticking up, plates flying in with a staggered
 * pop). Below the fold the sticky card deck carries the scroll motion in
 * pure CSS. Skipped under prefers-reduced-motion; entrance tweens clearProps
 * so the CSS Bloom hover keeps working.
 *
 * GSAP is imported dynamically so it stays out of the initial JS bundle; the
 * content remains fully rendered on the server and works without the tween.
 */
export function HomeMotion({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = scope.current;
    if (!root) return;
    // Headless captures freeze performance.now(), so GSAP tweens never
    // advance and the from-states would render as hidden content.
    // ?motion=off skips the intro for automated review.
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      new URLSearchParams(window.location.search).get('motion') === 'off'
    ) {
      return;
    }

    let cancelled = false;
    let revert = () => {};

    (async () => {
      const { gsap } = await import('gsap');
      if (cancelled) return;

      const ctx = gsap.context(() => {
        const mm = gsap.matchMedia();

        mm.add('(prefers-reduced-motion: no-preference)', () => {
          const boot = gsap.timeline({ defaults: { ease: 'power3.out' } });
          boot
            .from('.hm-skyline', {
              autoAlpha: 0,
              scale: 1.04,
              transformOrigin: '50% 100%',
              duration: 1.4,
              ease: 'power2.out',
              clearProps: 'opacity,visibility,transform',
            })
            .from('.hm-strip', { y: -30, autoAlpha: 0, duration: 0.6 }, '-=1.1')
            .from('.hm-title', { yPercent: 130, duration: 1.15, ease: 'power4.out' }, '-=0.2')
            .from('.hm-sub', { y: 18, autoAlpha: 0, duration: 0.65 }, '-=0.6')
            .from(
              '.hm-row .plate-shell',
              {
                y: 140,
                autoAlpha: 0,
                scale: 0.86,
                duration: 0.85,
                stagger: 0.08,
                ease: 'back.out(1.7)',
                clearProps: 'transform,opacity,visibility',
              },
              '-=0.4',
            )
            .from('.hm-hint', { autoAlpha: 0, duration: 0.6 }, '-=0.25');

          const count = root.querySelector<HTMLElement>('.hm-count');
          if (count) {
            const target = Number(count.dataset.count ?? '0');
            if (Number.isFinite(target) && target > 0) {
              const obj = { v: 0 };
              boot.to(
                obj,
                {
                  v: target,
                  duration: 1.7,
                  ease: 'power1.out',
                  onUpdate: () => {
                    count.textContent = Math.round(obj.v).toLocaleString('en-US');
                  },
                },
                0.25,
              );
            }
          }
        });

        revert = () => mm.revert();
      }, root);

      const contextRevert = revert;
      revert = () => {
        contextRevert();
        ctx.revert();
      };
    })();

    return () => {
      cancelled = true;
      revert();
    };
  }, []);

  return <div ref={scope}>{children}</div>;
}
