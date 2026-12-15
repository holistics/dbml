CREATE TABLE "orders" (
  "id" int,
  "version" int,
  PRIMARY KEY ("id", "version")
);

CREATE TABLE "products" (
  "id" int,
  "region" varchar(10),
  PRIMARY KEY ("id", "region")
);

CREATE TABLE "orders_products" (
  "orders_id" int,
  "orders_version" int,
  "products_id" int,
  "products_region" varchar(10),
  PRIMARY KEY ("orders_id", "orders_version", "products_id", "products_region")
);

ALTER TABLE "orders_products" ADD FOREIGN KEY ("orders_id", "orders_version") REFERENCES "orders" ("id", "version") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "orders_products" ADD FOREIGN KEY ("products_id", "products_region") REFERENCES "products" ("id", "region") DEFERRABLE INITIALLY IMMEDIATE;
