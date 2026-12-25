CREATE TABLE `t` (
  `id` int,
  `created_at` datetime DEFAULT (now()),
  `expires_on` date DEFAULT (curdate() + interval 1 year),
  `code` varchar(9) DEFAULT (CAST(1 AS CHAR)),
  `flag` int DEFAULT (CASE WHEN 1 > 0 THEN 1 ELSE 0 END),
  `total` int DEFAULT (1 /* `x` */ + 2)
);
