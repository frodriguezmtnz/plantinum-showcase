import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('GET /api/cron/link-games', () => {
  const originalSecret = process.env.CRON_SECRET;
  let linkPendingUnlinkedGames: ReturnType<typeof vi.fn>;
  let GET: typeof import('./route').GET;

  beforeEach(async () => {
    vi.resetModules();
    linkPendingUnlinkedGames = vi.fn();
    vi.doMock('@/lib/igdb-unlinked', () => ({ linkPendingUnlinkedGames }));
    process.env.CRON_SECRET = 'test-cron-secret';
    ({ GET } = await import('./route'));
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
    vi.restoreAllMocks();
  });

  const request = (authorization?: string) =>
    new Request('http://localhost/api/cron/link-games', {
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
    expect(linkPendingUnlinkedGames).not.toHaveBeenCalled();
  });

  it('rejects a missing or wrong bearer token without linking anything', async () => {
    for (const header of [undefined, 'Bearer wrong', 'Basic test-cron-secret', 'test-cron-secret']) {
      const response = await GET(request(header));
      expect(response.status).toBe(401);
    }
    expect(linkPendingUnlinkedGames).not.toHaveBeenCalled();
  });

  it('returns the linking summary', async () => {
    linkPendingUnlinkedGames.mockResolvedValue({
      checked: 3,
      linkedGroups: 2,
      platesLinked: 5,
      unmatched: 1,
    });
    const response = await GET(request('Bearer test-cron-secret'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      checked: 3,
      linkedGroups: 2,
      platesLinked: 5,
      unmatched: 1,
    });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 500 without leaking internals when linking fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    linkPendingUnlinkedGames.mockRejectedValue(new Error('FATAL: database password rejected'));
    const response = await GET(request('Bearer test-cron-secret'));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Link retry failed',
    });
    expect(spy).toHaveBeenCalled();
  });
});
