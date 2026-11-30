CREATE TABLE "products" (
  "id" integer PRIMARY KEY,
  "price" number,
  "weight" binary_float,
  "score" binary_double
);

-- Disable constraint checking for INSERT
SET CONSTRAINTS ALL DEFERRED;

INSERT INTO "products" ("price", "weight", "score")
VALUES (29.99, 1.5, 4.5);

SET CONSTRAINTS ALL IMMEDIATE;
COMMIT;