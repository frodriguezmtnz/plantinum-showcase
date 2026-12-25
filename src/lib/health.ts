export const HEALTH_TIMEOUT_MS = 3000;

export type HealthBody =
  | { ok: true; timestamp: string; release?: string }
  | { ok: false };

export interface HealthResult {
  status: 200 | 503;
  body: HealthBody;
}

export interface HealthOptions {
  timeoutMs?: number;
  now?: () => Date;
  release?: string;
}

/**
 * Runs a lightweight database probe with a short timeout and maps it to the
 * /api/health response. Failures return a generic payload on purpose: the
 * endpoint is public, so internal error details never leave the server.
 */
export async function checkHealth(
  checkDatabase: () => Promise<unknown>,
  options: HealthOptions = {},
): Promise<HealthResult> {
  const timeoutMs = options.timeoutMs ?? HEALTH_TIMEOUT_MS;
  const now = options.now ?? (() => new Date());
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('health check timed out')), timeoutMs);
    });
    await Promise.race([checkDatabase(), timeout]);

    const timestamp = now().toISOString();
    const release = options.release?.trim();
    return {
      status: 200,
      body: release ? { ok: true, timestamp, release } : { ok: true, timestamp },
    };
  } catch {
    return { status: 503, body: { ok: false } };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
