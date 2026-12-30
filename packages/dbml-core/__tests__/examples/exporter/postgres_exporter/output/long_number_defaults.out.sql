CREATE TABLE "counters" (
  "id" bigint PRIMARY KEY,
  "highest" bigint DEFAULT 9223372036854775807,
  "lowest" bigint DEFAULT -9223372036854775808,
  "ratio" decimal(30,20) DEFAULT 0.12345678901234567890,
  "small" bigint DEFAULT 5
);
