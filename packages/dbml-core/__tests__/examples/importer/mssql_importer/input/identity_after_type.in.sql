CREATE TABLE [dbo].[orders] (
  [id] INT IDENTITY(1,1) NOT NULL,
  [total] decimal(18,2) NOT NULL,
  CONSTRAINT [PK_orders] PRIMARY KEY CLUSTERED ([id] ASC)
)
GO

CREATE TABLE [order_lines] (
  [line_no] BIGINT IDENTITY (100, 5) PRIMARY KEY,
  [order_id] int NOT NULL
)
GO

CREATE TABLE [tickets] (
  [ticket_no] smallint IDENTITY,
  [title] nvarchar(255)
)
GO
