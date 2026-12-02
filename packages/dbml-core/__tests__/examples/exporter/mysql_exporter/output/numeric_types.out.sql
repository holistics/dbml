CREATE TABLE `products` (
  `id` int unsigned PRIMARY KEY AUTO_INCREMENT,
  `quantity` mediumint unsigned,
  `price` decimal unsigned,
  `weight` double precision,
  `rating` float unsigned,
  `code` fixed
);

-- Disable foreign key checks for INSERT
SET FOREIGN_KEY_CHECKS = 0;

INSERT INTO `products` (`quantity`, `price`, `weight`, `rating`, `code`)
VALUES
  (100, 29.99, 1.5, 4.5, 123.45),
  (-5, -10.5, -0.75, -3.2, -99.99);

-- Re-enable foreign key checks
SET FOREIGN_KEY_CHECKS = 1;