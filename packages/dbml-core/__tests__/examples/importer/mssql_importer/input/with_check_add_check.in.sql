CREATE TABLE [dbo].[products](
	[id] [int] NOT NULL,
	[price] [int] NOT NULL,
	[stock] [int] NULL,
	[status] [varchar](20) NULL
) ON [PRIMARY]
GO

ALTER TABLE [dbo].[products]  WITH CHECK ADD  CONSTRAINT [CK_products_price] CHECK  (([price]>(0)))
GO

ALTER TABLE [dbo].[products] CHECK CONSTRAINT [CK_products_price]
GO

ALTER TABLE [dbo].[products]  WITH NOCHECK ADD  CONSTRAINT [CK_products_stock] CHECK  (([stock]>=(0) AND [stock]<=(1000)))
GO

ALTER TABLE [dbo].[products]  WITH CHECK ADD CHECK  (([status]='sold' OR [status]='new'))
GO
