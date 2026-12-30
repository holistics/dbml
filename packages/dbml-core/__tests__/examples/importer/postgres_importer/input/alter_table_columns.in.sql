CREATE TABLE customers (
  id int PRIMARY KEY,
  legacy_code int UNIQUE
);

CREATE TABLE orders (
  id int PRIMARY KEY,
  total int,
  old_status text,
  legacy_customer int REFERENCES customers (legacy_code)
);

CREATE INDEX orders_status ON orders (old_status, total);
CREATE INDEX orders_total ON orders (total);
INSERT INTO orders VALUES (1, 100, 'open', NULL);

-- A foreign key on an added column
ALTER TABLE orders ADD COLUMN customer_id int;
ALTER TABLE orders ADD CONSTRAINT orders_customer FOREIGN KEY (customer_id) REFERENCES customers (id);

ALTER TABLE IF EXISTS ONLY public.orders
  ADD COLUMN parent_id int REFERENCES orders ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS total text,
  ADD status varchar(20) DEFAULT 'new' CHECK (status <> '');
CREATE INDEX orders_new_status ON orders (status);
COMMENT ON COLUMN orders.status IS 'Set by the shop';

-- Indexes and foreign keys that use the column go with it
ALTER TABLE orders DROP COLUMN old_status;
ALTER TABLE customers DROP COLUMN IF EXISTS legacy_code CASCADE;

-- Added again with another type
ALTER TABLE orders ADD COLUMN note int;
ALTER TABLE orders DROP note;
ALTER TABLE orders ADD COLUMN note text;

-- The primary key that a foreign key without columns points to
CREATE TABLE regions (id int PRIMARY KEY, name text);
CREATE TABLE shops (id int PRIMARY KEY, region_id int REFERENCES regions);
ALTER TABLE regions DROP COLUMN id CASCADE;

-- Not a column
ALTER TABLE orders ALTER COLUMN total DROP NOT NULL;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS total;
