import { describe, expect, it } from 'vitest';
import { isClientAbortError, isSentryEnabled } from '@/lib/sentry-filters';

describe('isClientAbortError', () => {
  it('matches the ECONNRESET "aborted" error from node:http', () => {
    const abort = Object.assign(new Error('aborted'), { code: 'ECONNRESET' });
    expect(isClientAbortError(abort)).toBe(true);
    expect(isClientAbortError(new Error('aborted'))).toBe(true);
  });

  it('does not match other errors or non-errors', () => {
    expect(isClientAbortError(new Error('boom'))).toBe(false);
    const reset = Object.assign(new Error('read ECONNRESET'), {
      code: 'ECONNRESET',
    });
    expect(isClientAbortError(reset)).toBe(false);
    expect(
      isClientAbortError(
        Object.assign(new Error('aborted'), { code: 'ECONNREFUSED' }),
      ),
    ).toBe(false);
    expect(isClientAbortError(undefined)).toBe(false);
    expect(isClientAbortError('aborted')).toBe(false);
  });
});

describe('isSentryEnabled', () => {
  it('is disabled without a DSN', () => {
    expect(isSentryEnabled(undefined, { nodeEnv: 'production' })).toBe(false);
    expect(isSentryEnabled('', { nodeEnv: 'production' })).toBe(false);
    expect(isSentryEnabled('   ', { nodeEnv: 'production' })).toBe(false);
  });

  it('is enabled with a DSN only in production', () => {
    expect(isSentryEnabled('https://dsn', { nodeEnv: 'production' })).toBe(true);
    expect(isSentryEnabled('https://dsn', { nodeEnv: 'development' })).toBe(false);
    expect(isSentryEnabled('https://dsn', { nodeEnv: 'test' })).toBe(false);
  });

  it('can be force-enabled locally for verification', () => {
    expect(
      isSentryEnabled('https://dsn', { nodeEnv: 'development', forceEnable: '1' }),
    ).toBe(true);
  });
});
