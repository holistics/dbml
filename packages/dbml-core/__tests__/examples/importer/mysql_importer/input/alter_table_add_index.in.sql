-- phpMyAdmin exports the keys of a table after its data
CREATE TABLE `users` (
  `id` int(11) NOT NULL,
  `email` varchar(255) NOT NULL,
  `first_name` varchar(50) DEFAULT NULL,
  `last_name` varchar(50) DEFAULT NULL,
  `role_id` int(11) DEFAULT NULL,
  `bio` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `users_email_unique` (`email`),
  ADD KEY `users_name` (`last_name`,`first_name` DESC) USING BTREE,
  ADD KEY `users_role_id` (`role_id`),
  ADD FULLTEXT KEY `users_bio` (`bio`);

ALTER TABLE users ADD CONSTRAINT users_role_email UNIQUE (role_id, email);
ALTER TABLE users ADD INDEX ((lower(email)));

-- the column is not imported, so its index is left out
ALTER TABLE users ADD COLUMN phone varchar(20), ADD INDEX users_phone (phone);

-- an index can be dropped, also in the statement that adds it again
CREATE TABLE posts (
  id int PRIMARY KEY,
  user_id int,
  title varchar(100),
  slug varchar(100),
  code varchar(20) UNIQUE,
  KEY posts_title (title),
  KEY (code, id)
);
ALTER TABLE posts ADD KEY posts_user (user_id), ADD UNIQUE KEY posts_slug (slug), ADD UNIQUE (title);
ALTER TABLE posts ADD KEY POSTS_USER (user_id, id), DROP KEY posts_user, DROP INDEX title;
DROP INDEX posts_title ON posts;
DROP INDEX code ON posts;
