import { describe, expect, it } from 'vitest';
import { safeEqual, seal, sha512Hex, unseal } from '../../src/lib/crypto';

const SECRET = 'a-test-secret-that-is-at-least-32-characters';

describe('seal and unseal', () => {
  it('round-trips a server key', async () => {
    const sealed = await seal('SB-Mid-server-abc123', SECRET);
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain('abc123');
    expect(await unseal(sealed, SECRET)).toBe('SB-Mid-server-abc123');
  });

  it('uses a fresh IV every time', async () => {
    const a = await seal('same', SECRET);
    const b = await seal('same', SECRET);
    expect(a).not.toBe(b);
  });

  it('fails with the wrong secret', async () => {
    const sealed = await seal('SB-Mid-server-abc123', SECRET);
    await expect(unseal(sealed, `${SECRET}-rotated`)).rejects.toThrow();
  });

  it('fails when the ciphertext was tampered with', async () => {
    const sealed = await seal('SB-Mid-server-abc123', SECRET);
    const [v, iv, ct] = sealed.split('.');
    const flipped = `${ct!.slice(0, -2)}${ct!.endsWith('AA') ? 'BA' : 'AA'}`;
    await expect(unseal(`${v}.${iv}.${flipped}`, SECRET)).rejects.toThrow();
  });

  it('refuses a short secret and an unknown format', async () => {
    await expect(seal('x', 'short')).rejects.toThrow(/32 characters/);
    await expect(unseal('v2.abc.def', SECRET)).rejects.toThrow(/Unknown sealed format/);
  });
});

describe('sha512Hex and safeEqual', () => {
  it('hashes like Node does', async () => {
    expect(await sha512Hex('abc')).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
  });

  it('compares strings', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
