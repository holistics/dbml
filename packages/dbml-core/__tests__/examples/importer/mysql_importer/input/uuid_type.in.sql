CREATE TABLE `clients` (
  `id` uuid NOT NULL DEFAULT (uuid()),
  `api_key` uuid NOT NULL,
  `parent_id` UUID DEFAULT NULL COMMENT 'Parent client',
  PRIMARY KEY (`id`),
  UNIQUE KEY `clients_api_key` (`api_key`)
);

CREATE TABLE sessions (
  uuid uuid PRIMARY KEY,
  client_id uuid NOT NULL,
  FOREIGN KEY (client_id) REFERENCES clients (id)
);
