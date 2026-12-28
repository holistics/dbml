CREATE TABLE `products` (
  `id` int NOT NULL,
  `price` decimal(10,2) CHECK (`price` > 0),
  `discount` decimal(10,2) DEFAULT (`price` * 0.1),
  `list_price` decimal(10,2) DEFAULT (`price`),
  `name` varchar(50),
  `status` varchar(10) CHECK (`products`.`status` in (_utf8mb4'new',_utf8mb4'old')),
  `attributes` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`attributes`)),
  PRIMARY KEY (`id`),
  KEY `idx_name` ((lower(`name`)) DESC),
  CONSTRAINT `products_chk_1` CHECK ((`discount` < `price`))
);

ALTER TABLE `products` ADD CONSTRAINT `products_chk_2` CHECK (`id` > 0);

CREATE INDEX `idx_total` ON `products` ((`price` - `discount`));
