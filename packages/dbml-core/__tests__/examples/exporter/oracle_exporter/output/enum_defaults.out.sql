CREATE TABLE "jobs" (
  "id" int PRIMARY KEY,
  "status" nvarchar2(255) DEFAULT 'created' CHECK ("status" IN ('created', 'in progress', 'done')),
  "previous_status" nvarchar2(255) DEFAULT 'in progress' CHECK ("previous_status" IN ('created', 'in progress', 'done')) NOT NULL,
  "next_status" nvarchar2(255) CHECK ("next_status" IN ('created', 'in progress', 'done')) NOT NULL,
  "last_status" nvarchar2(255) CHECK ("last_status" IN ('created', 'in progress', 'done'))
);
