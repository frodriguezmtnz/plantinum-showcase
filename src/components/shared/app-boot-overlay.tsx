/**
 * CSS-only boot curtain shown only when the app runs installed (standalone).
 * Mirrors the OS splash screen (white background + the same app icon), pops the
 * icon with a magenta halo and a glint, then fades itself out. No JavaScript:
 * it paints before hydration, never blocks clicks and respects reduced motion.
 */
export function AppBootOverlay() {
  return (
    <div className="app-boot" aria-hidden="true">
      <div className="app-boot__mark">
        {/* Plain <img>: the icon is precached by the service worker, so it
            paints instantly offline; next/image would go through the optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icons/icon-192.png"
          alt=""
          width={96}
          height={96}
          decoding="async"
        />
      </div>
    </div>
  );
}
