CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `is_active` bit(1) NOT NULL DEFAULT b'1',
  `flags` bit(8) DEFAULT B'00001111' COMMENT 'feature flags',
  `token` binary(2) DEFAULT x'00ff',
  `mask` int DEFAULT 0x1F,
  `code` varchar(10) DEFAULT 'b',
  PRIMARY KEY (`id`)
);
