import { describe, expect, it } from 'vitest';
import { limitAction, limitAuth } from '../../src/lib/limits';
import type { Bindings } from '../../src/types';

const limiter = (allowed: number) => {
  const seen: string[] = [];
  const binding = {
    async limit({ key }: { key: string }) {
      seen.push(key);
      return { success: seen.filter((k) => k === key).length <= allowed };
    },
  } as RateLimit;
  return { binding, seen };
};

describe('rate limits', () => {
  it('does nothing without a binding', async () => {
    await expect(limitAction({} as Bindings, 'u1')).resolves.toBeUndefined();
  });

  it('answers 429 rate_limited once the budget is spent', async () => {
    const { binding, seen } = limiter(2);
    const env = { ACTION_LIMIT: binding } as Bindings;
    await limitAction(env, 'u1');
    await limitAction(env, 'u1');
    await expect(limitAction(env, 'u1')).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
    await expect(limitAction(env, 'u2')).resolves.toBeUndefined();
    expect(seen[0]).toBe('act:u1');
  });

  it('keys sign-in by the connecting IP', async () => {
    const { binding, seen } = limiter(5);
    const req = new Request('https://x/api/auth/sign-in/email', { headers: { 'CF-Connecting-IP': '203.0.113.9' } });
    await limitAuth({ AUTH_LIMIT: binding } as Bindings, req);
    expect(seen).toEqual(['auth:203.0.113.9']);
  });

  it('lets requests through when the limiter itself fails', async () => {
    const broken = { limit: async () => Promise.reject(new Error('down')) } as unknown as RateLimit;
    await expect(limitAction({ ACTION_LIMIT: broken } as Bindings, 'u1')).resolves.toBeUndefined();
  });
});
