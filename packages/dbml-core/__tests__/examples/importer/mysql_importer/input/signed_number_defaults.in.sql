CREATE TABLE readings (
  id int PRIMARY KEY,
  floor int NOT NULL DEFAULT -5,
  offset_value decimal(5,2) DEFAULT -1.50,
  gain int DEFAULT +3,
  scale float DEFAULT -1.5e3,
  ratio float DEFAULT -.5,
  lowest bigint DEFAULT -9223372036854775808,
  wrapped int DEFAULT (-5),
  flags int DEFAULT ~1,
  label varchar(10) DEFAULT '-5'
);
