import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../../src/index';
import type { Bindings } from '../../src/types';

export const ORIGIN = 'http://localhost:5173';

/** Runs one request through the Worker, optionally with some bindings changed. */
export async function call(req: Request, overrides: Partial<Bindings> = {}) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, { ...env, ...overrides } as Bindings, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

/** A browser: keeps the session cookie between calls. */
export function client(overrides: Partial<Bindings> = {}) {
  const jar = new Map<string, string>();
  // Each browser gets its own address, so per-IP sign-in limits apply per test player.
  const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
  const send = async <T = any>(method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { Origin: ORIGIN, 'CF-Connecting-IP': ip };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await call(
      new Request(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
      overrides,
    );
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const i = pair!.indexOf('=');
      jar.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
    const data = (await res.json().catch(() => null)) as T;
    return { status: res.status, data };
  };
  return send;
}

let seq = 0;

export async function player(name: string, overrides: Partial<Bindings> = {}) {
  const send = client(overrides);
  seq += 1;
  const res = await send('POST', '/api/auth/sign-up/email', {
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '-')}-${seq}@example.com`,
    password: 'password123',
  });
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status} ${JSON.stringify(res.data)}`);
  return send;
}

/** A club with two padel courts, owned by a fresh account. */
export async function club(overrides: Partial<Bindings> = {}) {
  const owner = await player('Owner', overrides);
  const created = await owner('POST', '/api/clubs', {
    name: `Test Club ${seq}`,
    city: 'Jakarta',
    sports: ['padel'],
    courtCount: 2,
    basePricePerHour: 200000,
  });
  if (created.status !== 201) throw new Error(`club failed: ${JSON.stringify(created.data)}`);
  const courts = await owner('GET', `/api/admin/clubs/${created.data.id}/courts`);
  return { owner, id: created.data.id as string, slug: created.data.slug as string, courts: courts.data as { id: string }[] };
}

/** A date `days` from today in Jakarta time. */
export const jakartaDate = (days: number) =>
  new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

export { env };
