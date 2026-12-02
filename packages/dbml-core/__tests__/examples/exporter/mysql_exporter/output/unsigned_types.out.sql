CREATE TABLE `tablename` (
  `id` int unsigned PRIMARY KEY AUTO_INCREMENT,
  `idOtherTable` int unsigned,
  `score` float unsigned,
  `somedata` varchar(32)
);

-- Disable foreign key checks for INSERT
SET FOREIGN_KEY_CHECKS = 0;

INSERT INTO `tablename` (`idOtherTable`, `somedata`)
VALUES
  (10, 'sample1'),
  (20, 'sample2');

-- Re-enable foreign key checks
SET FOREIGN_KEY_CHECKS = 1;
