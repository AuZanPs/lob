-- Demo data for local development: one club at /c/demo-padel with four
-- courts, a price sheet, a membership and two open matches tomorrow evening.
-- Re-runnable: it clears the demo rows first.

DELETE FROM payment_orders WHERE club_id = 'demo_club';
DELETE FROM clubs WHERE id = 'demo_club';
DELETE FROM users WHERE id IN ('demo_rina', 'demo_bayu', 'demo_sari');

INSERT INTO clubs (id, slug, name, city, address, about, whatsapp, utc_offset_min, open_min, close_min,
  hold_minutes, cancel_hours, booking_window_days, plan, plan_until, created_at)
VALUES ('demo_club', 'demo-padel', 'Kemang Padel House', 'South Jakarta', 'Jl. Kemang Raya, South Jakarta',
  'Three panoramic padel courts and one pickleball court. Showers, racket rental and a small cafe.',
  '081200000000', 420, 360, 1440, 15, 24, 14, 'club',
  (cast(unixepoch('now', '+365 days') as integer) * 1000), (cast(unixepoch('now') as integer) * 1000));

INSERT INTO courts (id, club_id, name, sport, indoor, base_price_per_hour, active, sort) VALUES
  ('demo_c1', 'demo_club', 'Court 1', 'padel', 1, 250000, 1, 0),
  ('demo_c2', 'demo_club', 'Court 2', 'padel', 1, 250000, 1, 1),
  ('demo_c3', 'demo_club', 'Panoramic', 'padel', 1, 300000, 1, 2),
  ('demo_c4', 'demo_club', 'Pickleball', 'pickleball', 1, 150000, 1, 3);

-- Bit 0 = Sunday. 62 = Mon to Fri, 65 = Sat and Sun.
INSERT INTO price_rules (id, club_id, court_id, days, start_min, end_min, price_per_hour, label, sort) VALUES
  ('demo_r1', 'demo_club', NULL, 62, 360, 960, 200000, 'Off-peak', 0),
  ('demo_r2', 'demo_club', NULL, 62, 1020, 1320, 350000, 'Peak', 1),
  ('demo_r3', 'demo_club', NULL, 65, 420, 720, 350000, 'Weekend', 2),
  ('demo_r4', 'demo_club', 'demo_c4', 127, 360, 1440, 150000, 'Pickleball', 3);

INSERT INTO membership_plans (id, club_id, name, price_idr, discount_pct, booking_window_days, active) VALUES
  ('demo_m1', 'demo_club', 'Regular', 450000, 15, 21, 1);

INSERT INTO users (id, name, email, email_verified, level, sport, created_at, updated_at) VALUES
  ('demo_rina', 'Rina Wijaya', 'rina@demo.invalid', 0, 35, 'padel', 0, 0),
  ('demo_bayu', 'Bayu Pratama', 'bayu@demo.invalid', 0, 30, 'padel', 0, 0),
  ('demo_sari', 'Sari Lestari', 'sari@demo.invalid', 0, 28, 'pickleball', 0, 0);

-- Tomorrow 19:00 and 20:00 club time (UTC+7), as Unix ms.
INSERT INTO bookings (id, club_id, court_id, host_user_id, host_name, starts_at, ends_at, status, source,
  total_idr, split, invite_code, created_at)
VALUES
  ('demo_b1', 'demo_club', 'demo_c3', 'demo_rina', 'Rina Wijaya',
    (cast(unixepoch('now', '+7 hours', 'start of day', '+1 day', '-7 hours') as integer) * 1000) + 19 * 3600000,
    (cast(unixepoch('now', '+7 hours', 'start of day', '+1 day', '-7 hours') as integer) * 1000) + 20 * 3600000 + 1800000,
    'confirmed', 'online', 525000, 4, 'demoinvite1', 0),
  ('demo_b2', 'demo_club', 'demo_c4', 'demo_sari', 'Sari Lestari',
    (cast(unixepoch('now', '+7 hours', 'start of day', '+1 day', '-7 hours') as integer) * 1000) + 20 * 3600000,
    (cast(unixepoch('now', '+7 hours', 'start of day', '+1 day', '-7 hours') as integer) * 1000) + 21 * 3600000,
    'confirmed', 'online', 150000, 4, 'demoinvite2', 0);

INSERT INTO booking_slots (booking_id, court_id, slot_start)
SELECT 'demo_b1', 'demo_c3', starts_at + n * 1800000 FROM bookings, (SELECT 0 AS n UNION SELECT 1 UNION SELECT 2)
  WHERE id = 'demo_b1';
INSERT INTO booking_slots (booking_id, court_id, slot_start)
SELECT 'demo_b2', 'demo_c4', starts_at + n * 1800000 FROM bookings, (SELECT 0 AS n UNION SELECT 1)
  WHERE id = 'demo_b2';

INSERT INTO shares (id, booking_id, seat, user_id, name, amount_idr, status, paid_at, method) VALUES
  ('demo_s11', 'demo_b1', 1, 'demo_rina', 'Rina Wijaya', 132000, 'paid', 0, 'qris'),
  ('demo_s12', 'demo_b1', 2, 'demo_bayu', 'Bayu Pratama', 131000, 'paid', 0, 'gopay'),
  ('demo_s13', 'demo_b1', 3, NULL, NULL, 131000, 'pending', NULL, NULL),
  ('demo_s14', 'demo_b1', 4, NULL, NULL, 131000, 'pending', NULL, NULL),
  ('demo_s21', 'demo_b2', 1, 'demo_sari', 'Sari Lestari', 36000, 'paid', 0, 'qris'),
  ('demo_s22', 'demo_b2', 2, NULL, NULL, 38000, 'pending', NULL, NULL),
  ('demo_s23', 'demo_b2', 3, NULL, NULL, 38000, 'pending', NULL, NULL),
  ('demo_s24', 'demo_b2', 4, NULL, NULL, 38000, 'pending', NULL, NULL);

INSERT INTO matches (id, booking_id, club_id, level_min, level_max, note, status, starts_at)
SELECT 'demo_x1', 'demo_b1', 'demo_club', 30, 40, 'Friendly, mixed doubles', 'open', starts_at FROM bookings WHERE id = 'demo_b1';
INSERT INTO matches (id, booking_id, club_id, level_min, level_max, note, status, starts_at)
SELECT 'demo_x2', 'demo_b2', 'demo_club', 10, 70, 'Beginners welcome, paddles to borrow', 'open', starts_at FROM bookings WHERE id = 'demo_b2';
