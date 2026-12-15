CREATE TABLE [dbo].[explicit_dbo] (
  [id] int NOT NULL
)
GO

CREATE TABLE [implicit_dbo] (
  [id] int NOT NULL
)
GO

CREATE TABLE [sales].[orders] (
  [id] int NOT NULL
)
GO

EXEC sp_addextendedproperty
  @name = N'MS_Description', @value = 'Table with explicit dbo schema',
  @level0type = N'Schema', @level0name = 'dbo',
  @level1type = N'Table', @level1name = 'explicit_dbo'
GO

EXEC sp_addextendedproperty
  @name = N'MS_Description', @value = 'Column with explicit dbo schema',
  @level0type = N'Schema', @level0name = 'dbo',
  @level1type = N'Table', @level1name = 'explicit_dbo',
  @level2type = N'Column', @level2name = 'id'
GO

EXEC sp_addextendedproperty
  @name = N'MS_Description', @value = 'Table without schema in CREATE TABLE',
  @level0type = N'Schema', @level0name = 'dbo',
  @level1type = N'Table', @level1name = 'implicit_dbo'
GO

EXEC sp_addextendedproperty
  @name = N'MS_Description', @value = 'Column in a non-dbo schema',
  @level0type = N'Schema', @level0name = 'sales',
  @level1type = N'Table', @level1name = 'orders',
  @level2type = N'Column', @level2name = 'id'
GO
