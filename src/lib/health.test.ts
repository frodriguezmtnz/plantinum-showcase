import { describe, expect, it } from 'vitest';
import { checkHealth } from '@/lib/health';

const fixedNow = () => new Date('2026-12-25T10:00:00.000Z');

describe('checkHealth', () => {
  it('returns 200 with timestamp and release when the database responds', async () => {
    const result = await checkHealth(async () => [{ '?column?': 1 }], {
      now: fixedNow,
      release: 'abc1234',
    });

    expect(result).toEqual({
      status: 200,
      body: { ok: true, timestamp: '2026-12-25T10:00:00.000Z', release: 'abc1234' },
    });
  });

  it('omits release when it is not configured', async () => {
    const result = await checkHealth(async () => undefined, { now: fixedNow });

    expect(result).toEqual({
      status: 200,
      body: { ok: true, timestamp: '2026-12-25T10:00:00.000Z' },
    });
  });

  it('returns 503 without leaking error details when the database fails', async () => {
    const result = await checkHealth(async () => {
      throw new Error('FATAL: password authentication failed for user "postgres"');
    });

    expect(result).toEqual({ status: 503, body: { ok: false } });
  });

  it('returns 503 when the database probe exceeds the timeout', async () => {
    const result = await checkHealth(() => new Promise(() => {}), { timeoutMs: 10 });

    expect(result).toEqual({ status: 503, body: { ok: false } });
  });
});
