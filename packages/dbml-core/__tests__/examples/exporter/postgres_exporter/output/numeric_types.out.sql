CREATE TABLE "products" (
  "id" serial PRIMARY KEY,
  "quantity" int2,
  "total" int8,
  "price" double precision,
  "weight" float4,
  "score" float8,
  "cost" money
);

-- Defer constraint checking for INSERT
BEGIN;
SET CONSTRAINTS ALL DEFERRED;

INSERT INTO "products" ("quantity", "total", "price", "weight", "score", "cost")
VALUES
  (100, 50000, 29.99, 1.5, 4.5, 9.99),
  (-5, -1000, -10.5, -0.75, -3.2, -5);

SET CONSTRAINTS ALL IMMEDIATE;
COMMIT;