import { describe, expect, it } from 'vitest';
import { amountMatches, fetchStatus, outcomeOf, verifySignature } from '../../src/lib/payments';

// sha512("s_abc_123" + "200" + "150000.00" + "SB-Mid-server-TEST"), computed
// once with Node's crypto so the test does not depend on our own hashing.
const SIGNATURE =
  'cbd2c217762f23600ee3c127741a094f41c4548a56df7b477968c2f5b8cbab4509adf671a4b19881f7dd0b0a6f15aa2c9a6cfe0d19b0ece1ab4e94fb3ea39623';
const KEY = 'SB-Mid-server-TEST';
const note = { order_id: 's_abc_123', status_code: '200', gross_amount: '150000.00', signature_key: SIGNATURE };

describe('verifySignature', () => {
  it('accepts the signature Midtrans computes', async () => {
    expect(await verifySignature(note, KEY)).toBe(true);
  });

  it('accepts an upper-case signature', async () => {
    expect(await verifySignature({ ...note, signature_key: SIGNATURE.toUpperCase() }, KEY)).toBe(true);
  });

  it('rejects another server key', async () => {
    expect(await verifySignature(note, 'SB-Mid-server-OTHER')).toBe(false);
  });

  it('rejects a changed amount, status or order', async () => {
    expect(await verifySignature({ ...note, gross_amount: '1.00' }, KEY)).toBe(false);
    expect(await verifySignature({ ...note, status_code: '201' }, KEY)).toBe(false);
    expect(await verifySignature({ ...note, order_id: 's_abc_124' }, KEY)).toBe(false);
  });

  it('rejects a notification with fields missing', async () => {
    expect(await verifySignature({ ...note, signature_key: undefined }, KEY)).toBe(false);
    expect(await verifySignature({ ...note, gross_amount: undefined }, KEY)).toBe(false);
  });
});

describe('outcomeOf', () => {
  const cases: [Parameters<typeof outcomeOf>[0], 'paid' | 'failed' | null][] = [
    [{ transaction_status: 'settlement' }, 'paid'],
    [{ transaction_status: 'capture', fraud_status: 'accept' }, 'paid'],
    [{ transaction_status: 'capture' }, 'paid'],
    [{ transaction_status: 'capture', fraud_status: 'challenge' }, null],
    [{ transaction_status: 'capture', fraud_status: 'deny' }, null],
    [{ transaction_status: 'pending' }, null],
    [{ transaction_status: 'authorize' }, null],
    [{ transaction_status: 'deny' }, 'failed'],
    [{ transaction_status: 'cancel' }, 'failed'],
    [{ transaction_status: 'expire' }, 'failed'],
    [{ transaction_status: 'failure' }, 'failed'],
    [{ transaction_status: 'refund' }, null],
    [{}, null],
  ];
  it.each(cases)('%j maps to %s', (n, expected) => {
    expect(outcomeOf(n)).toBe(expected);
  });
});

describe('amountMatches', () => {
  it('reads Midtrans amounts with or without decimals', () => {
    expect(amountMatches('150000.00', 150000)).toBe(true);
    expect(amountMatches('150000', 150000)).toBe(true);
  });

  it('rejects other amounts and junk', () => {
    expect(amountMatches('150000.01', 150000)).toBe(false);
    expect(amountMatches('149999.99', 150000)).toBe(false);
    expect(amountMatches('1.5e5', 150000)).toBe(false);
    expect(amountMatches('-150000', 150000)).toBe(false);
    expect(amountMatches('', 150000)).toBe(false);
    expect(amountMatches(undefined, 150000)).toBe(false);
  });
});

describe('fetchStatus', () => {
  const account = { serverKey: KEY, mode: 'sandbox' as const };

  it('asks the sandbox status API with the server key', async () => {
    let seen: { url: string; auth: string | null } | null = null;
    const fake = (async (url: string, init?: RequestInit) => {
      seen = { url, auth: new Headers(init?.headers).get('Authorization') };
      return Response.json({ order_id: 's_abc_123', transaction_status: 'settlement', gross_amount: '150000.00' });
    }) as typeof fetch;
    const status = await fetchStatus(account, 's_abc_123', fake);
    expect(status?.transaction_status).toBe('settlement');
    expect(seen).toEqual({
      url: 'https://api.sandbox.midtrans.com/v2/s_abc_123/status',
      auth: `Basic ${btoa(`${KEY}:`)}`,
    });
  });

  it('uses the production host for production accounts', async () => {
    let url = '';
    const fake = (async (u: string) => {
      url = u;
      return Response.json({});
    }) as typeof fetch;
    await fetchStatus({ ...account, mode: 'production' }, 'b_x_1', fake);
    expect(url).toBe('https://api.midtrans.com/v2/b_x_1/status');
  });

  it('returns null when Midtrans fails or cannot be reached', async () => {
    const down = (async () => new Response('busy', { status: 503 })) as typeof fetch;
    const offline = (async () => {
      throw new TypeError('network');
    }) as typeof fetch;
    expect(await fetchStatus(account, 's_1', down)).toBeNull();
    expect(await fetchStatus(account, 's_1', offline)).toBeNull();
  });
});
