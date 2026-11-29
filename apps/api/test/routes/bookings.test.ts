import { describe, expect, it } from 'vitest';
import { club, env, jakartaDate, player } from './helpers';

const date = jakartaDate(3);

describe('booking a court', () => {
  it('refuses a second player on an overlapping time with 409 slot_taken', async () => {
    const c = await club();
    const rina = await player('Rina');
    const bayu = await player('Bayu');
    const first = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[0]!.id,
      date,
      startMin: 600,
      durationMin: 90,
      split: 4,
    });
    expect(first.status).toBe(201);
    expect(first.data.booking.status).toBe('held');
    expect(first.data.booking.cancelHours).toBe(24);
    expect(first.data.booking).toHaveProperty('clubAddress', null);

    const second = await bayu('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[0]!.id,
      date,
      startMin: 630,
      durationMin: 60,
      split: 1,
    });
    expect(second.status).toBe(409);
    expect(second.data.code).toBe('slot_taken');

    // The other court is free at the same time.
    const other = await bayu('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[1]!.id,
      date,
      startMin: 630,
      durationMin: 60,
      split: 1,
    });
    expect(other.status).toBe(201);
  });

  it('tells a player they already hold the time instead of calling it taken', async () => {
    const c = await club();
    const rina = await player('Rina');
    const body = { courtId: c.courts[0]!.id, date, startMin: 720, durationMin: 60, split: 2 };
    expect((await rina('POST', `/api/clubs/${c.slug}/bookings`, body)).status).toBe(201);
    const again = await rina('POST', `/api/clubs/${c.slug}/bookings`, { ...body, startMin: 750 });
    expect(again.status).toBe(409);
    expect(again.data.code).toBe('already_held');
  });

  it('caps how many unpaid holds one player keeps', async () => {
    const c = await club();
    const rina = await player('Rina');
    for (const startMin of [600, 720, 840]) {
      const res = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
        courtId: c.courts[0]!.id,
        date,
        startMin,
        durationMin: 60,
        split: 1,
      });
      expect(res.status).toBe(201);
    }
    const fourth = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[1]!.id,
      date,
      startMin: 600,
      durationMin: 60,
      split: 1,
    });
    expect(fourth.status).toBe(409);
    expect(fourth.data.code).toBe('too_many_holds');
  });

  it('refuses an open match with no seat to fill', async () => {
    const c = await club();
    const rina = await player('Rina');
    const res = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[0]!.id,
      date,
      startMin: 600,
      durationMin: 60,
      split: 1,
      openMatch: { levelMin: 30, levelMax: 40 },
    });
    expect(res.status).toBe(422);
  });
});

describe('club changes keep existing bookings', () => {
  it('shows a game booked before the hours changed as taken, and the rest as closed', async () => {
    const c = await club();
    const rina = await player('Rina');
    const booked = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[0]!.id,
      date,
      startMin: 390,
      durationMin: 60,
      split: 1,
    });
    expect(booked.status).toBe(201);
    const patched = await c.owner('PATCH', `/api/admin/clubs/${c.id}/settings`, { openMin: 480, closeMin: 1320 });
    expect(patched.status).toBe(200);

    const avail = await rina('GET', `/api/clubs/${c.slug}/availability?date=${date}`);
    expect(avail.status).toBe(200);
    const slots = avail.data.courts.find((x: { courtId: string }) => x.courtId === c.courts[0]!.id).slots;
    const at = (m: number) => slots.find((s: { startMin: number }) => s.startMin === m)?.state;
    expect(at(360)).toBeUndefined();
    expect(at(390)).toBe('taken');
    expect(at(420)).toBe('taken');
    expect(at(450)).toBe('closed');
    expect(at(480)).toBe('free');
    expect(at(1320)).toBeUndefined();

    const mine = await rina('GET', `/api/bookings/${booked.data.booking.id}`);
    expect(mine.status).toBe(200);
  });

  it('keeps bookings on a court that is switched off, and the sheet still shows the court', async () => {
    const c = await club();
    const rina = await player('Rina');
    const booked = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[1]!.id,
      date,
      startMin: 600,
      durationMin: 60,
      split: 1,
    });
    const off = await c.owner('PATCH', `/api/admin/clubs/${c.id}/courts/${c.courts[1]!.id}`, { active: false });
    expect(off.data.active).toBe(false);

    expect((await rina('GET', `/api/bookings/${booked.data.booking.id}`)).status).toBe(200);
    const rows = await env.DB.prepare('SELECT count(*) AS n FROM booking_slots WHERE booking_id = ?')
      .bind(booked.data.booking.id)
      .first<{ n: number }>();
    expect(rows?.n).toBe(2);

    const overview = await c.owner('GET', `/api/admin/clubs/${c.id}/overview?date=${date}`);
    expect(overview.data.bookings.map((b: { id: string }) => b.id)).toContain(booked.data.booking.id);
    const court = overview.data.club.courts.find((x: { id: string }) => x.id === c.courts[1]!.id);
    expect(court?.active).toBe(false);
  });
});

describe('admin routes stay inside their club', () => {
  it('will not touch another club’s booking, court or plan', async () => {
    const a = await club();
    const b = await club();
    const rina = await player('Rina');
    const booked = await rina('POST', `/api/clubs/${b.slug}/bookings`, {
      courtId: b.courts[0]!.id,
      date,
      startMin: 600,
      durationMin: 60,
      split: 1,
    });
    const id = booked.data.booking.id;
    expect((await a.owner('GET', `/api/admin/clubs/${a.id}/bookings/${id}`)).status).toBe(404);
    expect((await a.owner('POST', `/api/admin/clubs/${a.id}/bookings/${id}/cancel`)).status).toBe(404);
    expect((await a.owner('PATCH', `/api/admin/clubs/${a.id}/courts/${b.courts[0]!.id}`, { active: false })).status).toBe(404);
    expect((await a.owner('GET', `/api/admin/clubs/${b.id}/overview`)).status).toBe(403);
    expect((await rina('GET', `/api/admin/clubs/${b.id}/refunds`)).status).toBe(403);
  });
});
