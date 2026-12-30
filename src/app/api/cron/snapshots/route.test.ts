import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/history', () => ({
  ensureSnapshots: vi.fn(),
}));

describe('GET /api/cron/snapshots', () => {
  const originalSecret = process.env.CRON_SECRET;
  let ensureSnapshots: ReturnType<typeof vi.fn>;
  let GET: typeof import('./route').GET;

  beforeEach(async () => {
    vi.resetModules();
    ensureSnapshots = vi.fn();
    vi.doMock('@/lib/history', () => ({ ensureSnapshots }));
    process.env.CRON_SECRET = 'test-cron-secret';
    ({ GET } = await import('./route'));
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
    vi.restoreAllMocks();
  });

  const request = (authorization?: string) =>
    new Request('http://localhost/api/cron/snapshots', {
      headers: authorization ? { authorization } : {},
    });

  it('returns 503 when CRON_SECRET is not configured', async () => {
    delete process.env.CRON_SECRET;
    const response = await GET(request('Bearer anything'));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      ok: false,
      error: 'CRON_SECRET is not configured',
    });
    expect(ensureSnapshots).not.toHaveBeenCalled();
  });

  it('rejects a missing or wrong bearer token without touching snapshots', async () => {
    for (const header of [undefined, 'Bearer wrong', 'Basic test-cron-secret', 'test-cron-secret']) {
      const response = await GET(request(header));
      expect(response.status).toBe(401);
    }
    expect(ensureSnapshots).not.toHaveBeenCalled();
  });

  it('freezes closed months and returns the number of created rows', async () => {
    ensureSnapshots.mockResolvedValue(3);
    const response = await GET(request('Bearer test-cron-secret'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, created: 3 });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 500 without leaking internals when the snapshot fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    ensureSnapshots.mockRejectedValue(new Error('FATAL: database password rejected'));
    const response = await GET(request('Bearer test-cron-secret'));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Snapshot failed',
    });
    expect(spy).toHaveBeenCalled();
  });
});
