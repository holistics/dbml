CREATE TABLE [dbo].[customers](
	[id] [int] NOT NULL,
	[name] [nvarchar](50) NULL
) ON [PRIMARY]
GO

CREATE TABLE [sales].[orders](
	[id] [int] NOT NULL
) ON [PRIMARY]
GO

EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N'The customer''s full name' , @level0type=N'SCHEMA',@level0name=N'dbo', @level1type=N'TABLE',@level1name=N'customers', @level2type=N'COLUMN',@level2name=N'name'
GO

EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N'People who can place an order' , @level0type=N'SCHEMA',@level0name=N'dbo', @level1type=N'TABLE',@level1name=N'customers'
GO

EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N'Order number' , @level0type=N'SCHEMA',@level0name=N'sales', @level1type=N'TABLE',@level1name=N'orders', @level2type=N'COLUMN',@level2name=N'id'
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unicode text, plain names', @level0type = N'Schema', @level0name = 'sales', @level1type = N'Table', @level1name = 'orders'
GO

DECLARE @v sql_variant
SET @v = N'A value the importer cannot read'
EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=@v , @level0type=N'SCHEMA',@level0name=N'dbo', @level1type=N'TABLE',@level1name=N'customers', @level2type=N'COLUMN',@level2name=N'id'
GO

EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N'A description of the schema' , @level0type=N'SCHEMA',@level0name=N'sales'
GO

EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N'A description of the database'
GO
