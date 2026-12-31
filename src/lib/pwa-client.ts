export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    window.matchMedia('(display-mode: standalone)').matches || iosStandalone
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  // iPadOS 13+ reports a Macintosh UA but still exposes touch points.
  return /macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}
