CREATE SCHEMA [shop]
GO

CREATE TABLE [users] (
  [id] integer PRIMARY KEY IDENTITY(1, 1),
  [name] nvarchar(255)
)
GO

CREATE TABLE [logs] (
  [id] integer PRIMARY KEY IDENTITY(1, 1),
  [message] nvarchar(255)
)
GO

CREATE TABLE [shop].[orders] (
  [id] bigint PRIMARY KEY IDENTITY(1, 1),
  [total] integer
)
GO

-- Disable constraint checks for tables with data
ALTER TABLE [users] NOCHECK CONSTRAINT ALL;
GO
ALTER TABLE [logs] NOCHECK CONSTRAINT ALL;
GO
ALTER TABLE [shop].[orders] NOCHECK CONSTRAINT ALL;
GO

SET IDENTITY_INSERT [users] ON;
GO
INSERT INTO [users] ([id], [name])
VALUES
  (1, 'Alice'),
  (2, 'Bob');
GO
SET IDENTITY_INSERT [users] OFF;
GO
INSERT INTO [logs] ([message])
VALUES
  ('started');
GO
SET IDENTITY_INSERT [shop].[orders] ON;
GO
INSERT INTO [shop].[orders] ([total], [id])
VALUES
  (500, 10);
GO
SET IDENTITY_INSERT [shop].[orders] OFF;
GO

-- Re-enable constraint checks
ALTER TABLE [users] WITH CHECK CHECK CONSTRAINT ALL;
GO
ALTER TABLE [logs] WITH CHECK CHECK CONSTRAINT ALL;
GO
ALTER TABLE [shop].[orders] WITH CHECK CHECK CONSTRAINT ALL;
GO
