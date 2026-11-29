import { describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../../src/types';
import { client } from './helpers';

/** A stand-in for the Email Service binding that keeps what it was asked to send. */
function mailbox() {
  const sent: { to: string; subject: string; text: string }[] = [];
  const EMAIL = { send: vi.fn(async (m: { to: string; subject: string; text: string }) => void sent.push(m)) };
  const env: Partial<Bindings> = { EMAIL: EMAIL as unknown as SendEmail, EMAIL_FROM: 'Lob <hello@lob.test>' };
  const link = (subject: string) => {
    const mail = [...sent].reverse().find((m) => m.subject.includes(subject));
    const url = mail?.text.match(/https?:\/\/\S+/)?.[0];
    if (!url) throw new Error(`no mail for ${subject}`);
    return new URL(url);
  };
  return { env, sent, link };
}

describe('account mail', () => {
  it('without mail configured, signs the player straight in', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const send = client();
    const res = await send('POST', '/api/auth/sign-up/email', { name: 'Dev', email: 'dev@example.com', password: 'password123' });
    expect(res.status).toBe(200);
    expect((await send('GET', '/api/me')).status).toBe(200);
    expect(log.mock.calls.flat().join('\n')).toContain('/api/auth/verify-email?token=');
    log.mockRestore();
  });

  it('with mail configured, waits for the address to be confirmed', async () => {
    const box = mailbox();
    const send = client(box.env);
    const email = 'rina.verify@example.com';
    const up = await send('POST', '/api/auth/sign-up/email', { name: 'Rina Wijaya', email, password: 'password123', callbackURL: '/me' });
    expect(up.status).toBe(200);
    expect(up.data.token).toBeNull();
    expect((await send('GET', '/api/me')).status).toBe(401);
    expect(box.sent[0]).toMatchObject({ to: email, subject: 'Confirm your email for Lob' });
    expect(box.sent[0]!.text).toContain('Hi Rina');

    const early = await send('POST', '/api/auth/sign-in/email', { email, password: 'password123' });
    expect(early.status).toBe(403);
    expect(early.data.code).toBe('EMAIL_NOT_VERIFIED');

    const verify = box.link('Confirm your email');
    const confirmed = await send('GET', `${verify.pathname}${verify.search}`);
    expect([200, 302]).toContain(confirmed.status);
    expect((await send('GET', '/api/me')).status).toBe(200);
  });

  it('resets a password through the mailed link', async () => {
    const box = mailbox();
    const send = client(box.env);
    const email = 'bayu.reset@example.com';
    await send('POST', '/api/auth/sign-up/email', { name: 'Bayu', email, password: 'password123' });
    const verify = box.link('Confirm your email');
    await send('GET', `${verify.pathname}${verify.search}`);

    const asked = await send('POST', '/api/auth/request-password-reset', { email, redirectTo: '/reset-password' });
    expect(asked.status).toBe(200);
    const reset = box.link('Reset your Lob password');
    const token = reset.pathname.split('/').pop()!;
    expect(reset.searchParams.get('callbackURL')).toBe('/reset-password');

    const done = await send('POST', '/api/auth/reset-password', { newPassword: 'new-password-456', token });
    expect(done.status).toBe(200);
    const fresh = client(box.env);
    expect((await fresh('POST', '/api/auth/sign-in/email', { email, password: 'password123' })).status).toBe(401);
    expect((await fresh('POST', '/api/auth/sign-in/email', { email, password: 'new-password-456' })).status).toBe(200);
  });

  it('answers 429 rate_limited after too many sign-in attempts from one address', async () => {
    const send = client();
    let last = 0;
    let code: string | undefined;
    for (let i = 0; i < 25 && last !== 429; i += 1) {
      const res = await send('POST', '/api/auth/sign-in/email', { email: 'nobody@example.com', password: 'wrong-password' });
      last = res.status;
      code = res.data?.code;
    }
    expect(last).toBe(429);
    expect(code).toBe('rate_limited');
  });
});
