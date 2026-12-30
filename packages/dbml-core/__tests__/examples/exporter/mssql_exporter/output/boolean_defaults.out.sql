CREATE TABLE [users] (
  [id] int PRIMARY KEY,
  [is_active] bit NOT NULL DEFAULT (1),
  [is_admin] bit DEFAULT (0)
)
GO
