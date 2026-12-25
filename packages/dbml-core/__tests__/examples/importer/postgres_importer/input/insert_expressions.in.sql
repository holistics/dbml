CREATE TABLE payments (
  id integer PRIMARY KEY,
  note text,
  amount numeric,
  paid_at timestamptz,
  tags text[],
  settled boolean
);

-- constants with a sign or a cast
INSERT INTO payments (id, note, amount, paid_at, tags, settled) VALUES
  (1, 'refund', -1.5, '2024-01-15 10:30:00+00'::timestamptz, NULL, true),
  (2, 'it''s -1'::text, - 20::numeric(10, 2), NULL::timestamptz, '{a,b}'::text[], FALSE),
  (3, NULL, +7, DEFAULT, NULL, 't');

-- operators, in a table without a column list
INSERT INTO payments VALUES
  (4, 'a' || '-' || upper('b'), 10 * 2, now() - interval '1 day', ARRAY['a', 'b'] || 'c'::text, NOT true),
  (5, 'c' || 5, -(1 + 2) * 3, '2024-01-15 10:30'::timestamp AT TIME ZONE 'UTC', NULL, 5 BETWEEN 1 AND 10),
  (6, NULL, 1 /* `net` */ + 2, NULL, NULL, 'x' IS NULL OR 1 > 2);

-- keywords, casts and brackets around a value
INSERT INTO payments (id, note, amount, paid_at, tags, settled) VALUES
  (7, CASE WHEN true THEN 'yes' ELSE 'no' END, CAST('-5' AS numeric), now()::date, ARRAY[]::text[], (SELECT count(*) > 0 FROM payments)),
  (8, ROW(1, -2)::text, (ARRAY[10, 20])[2], timestamp with time zone '2024-01-15 10:30:00+00', ARRAY['a, b', 'c'], false);
