CREATE TABLE [日本] (
  [id] integer PRIMARY KEY,
  [name] nvarchar(255) DEFAULT N'café',
  [status] nvarchar(255) CHECK ([status] IN (N'ação', 'ok')),
  [created_on] date
)
GO

CREATE TABLE [plain] (
  [id] integer
)
GO

EXEC sp_addextendedproperty
@name = N'Table_Description',
@value = N'テーブル',
@level0type = N'Schema', @level0name = 'dbo',
@level1type = N'Table',  @level1name = N'日本';
GO

EXEC sp_addextendedproperty
@name = N'Column_Description',
@value = N'L''été',
@level0type = N'Schema', @level0name = 'dbo',
@level1type = N'Table',  @level1name = N'日本',
@level2type = N'Column', @level2name = 'name';
GO

EXEC sp_addextendedproperty
@name = N'Table_Description',
@value = 'ascii',
@level0type = N'Schema', @level0name = 'dbo',
@level1type = N'Table',  @level1name = 'plain';
GO

-- Disable constraint checks for tables with data
ALTER TABLE [日本] NOCHECK CONSTRAINT ALL;
GO

INSERT INTO [日本] ([id], [name], [status], [created_on])
VALUES
  (1, N'日本', N'ação', '2024-01-15'),
  (2, N'L''été 😀', 'ok', NULL),
  (3, '', NULL, '2024-01-15'),
  (4, 'ascii', 'ok', '2024-01-15');
GO

-- Re-enable constraint checks
ALTER TABLE [日本] WITH CHECK CHECK CONSTRAINT ALL;
GO
