CREATE TABLE [products] (
  [id] integer PRIMARY KEY,
  [quantity] smallint,
  [price] money,
  [discount] smallmoney
)
GO

-- Disable constraint checks for tables with data
ALTER TABLE [products] NOCHECK CONSTRAINT ALL;
GO

INSERT INTO [products] ([quantity], [price], [discount])
VALUES
  (100, 29.99, 5),
  (-5, -10.5, -3.25);
GO

-- Re-enable constraint checks
ALTER TABLE [products] WITH CHECK CHECK CONSTRAINT ALL;
GO