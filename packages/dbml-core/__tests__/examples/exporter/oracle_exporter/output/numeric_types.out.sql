CREATE TABLE "products" (
  "id" integer PRIMARY KEY,
  "price" number,
  "weight" binary_float,
  "score" binary_double
);

-- Disable constraint checking for INSERT
SET CONSTRAINTS ALL DEFERRED;

INSERT ALL
  INTO "products" ("price", "weight", "score") VALUES (29.99, 1.5, 4.5)
  INTO "products" ("price", "weight", "score") VALUES (-10.5, -0.75, -3.2)
SELECT * FROM dual;

SET CONSTRAINTS ALL IMMEDIATE;
COMMIT;