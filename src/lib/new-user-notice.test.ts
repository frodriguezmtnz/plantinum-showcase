import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearOutbox, getOutbox } from '@/lib/email/send';
import { notifyNewUser } from '@/lib/new-user-notice';

const ENV_KEYS = [
  'EMAIL_TRANSPORT',
  'NEW_USER_NOTIFY_EMAIL',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'NEXT_PUBLIC_SITE_URL',
] as const;

let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = {};
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  process.env.EMAIL_TRANSPORT = 'memory';
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  delete process.env.NEW_USER_NOTIFY_EMAIL;
  clearOutbox();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllGlobals();
  clearOutbox();
});

describe('notifyNewUser', () => {
  it('emails the configured admin with the handle and origin only', async () => {
    process.env.NEW_USER_NOTIFY_EMAIL = 'admin@example.com';

    await notifyNewUser({
      username: 'hunter',
      provider: 'google',
      createdAt: new Date('2026-03-04T10:15:00.000Z'),
    });

    const outbox = getOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      kind: 'new-user-notice',
      to: 'admin@example.com',
    });
    expect(outbox[0]?.subject).toBe('New user registered: @hunter');
    expect(outbox[0]?.text).toContain('Google');
  });

  it('skips the admin email when NEW_USER_NOTIFY_EMAIL is empty', async () => {
    await notifyNewUser({ username: 'hunter', provider: 'credentials' });

    expect(getOutbox()).toHaveLength(0);
  });

  it('sends Telegram when configured and never throws if it fails', async () => {
    process.env.NEW_USER_NOTIFY_EMAIL = 'admin@example.com';
    process.env.TELEGRAM_BOT_TOKEN = 'token';
    process.env.TELEGRAM_CHAT_ID = '42';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://example.com';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => {
      throw new Error('network down');
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      notifyNewUser({ username: 'hunter', provider: 'credentials' }),
    ).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getOutbox()).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
