/**
 * Callback URLs travel through query strings and OAuth state. Only accept
 * same-site relative paths: never "//host", absolute URLs, protocol-relative
 * tricks or backslash/control-character variants that browsers normalize into
 * an off-site URL (e.g. `/\evil.com`).
 */
const FORBIDDEN_BACKSLASH_OR_CONTROL = /[\u0000-\u001f\u007f\\]/;
const SENTINEL_BASE = "https://site.invalid";

export function safeRelativeCallback(
  value: string | null | undefined,
  fallback = "/",
): string {
  const candidate = (value ?? "").trim();
  if (!candidate) return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return fallback;
  if (FORBIDDEN_BACKSLASH_OR_CONTROL.test(candidate)) return fallback;

  try {
    const resolved = new URL(candidate, SENTINEL_BASE);
    if (resolved.origin !== SENTINEL_BASE) return fallback;
    if (!resolved.pathname.startsWith("/") || resolved.pathname.startsWith("//")) {
      return fallback;
    }
  } catch {
    return fallback;
  }

  return candidate;
}
