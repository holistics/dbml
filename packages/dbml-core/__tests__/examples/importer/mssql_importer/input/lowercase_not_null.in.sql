create table [users] (
  [id] int not null primary key,
  [email] nvarchar(255) not null,
  [nickname] nvarchar(50) null,
  [age] int Not Null
)
GO

create table [posts] (
  [id] int not null primary key,
  [user_id] int not null references [users] ([id])
)
GO

alter table [posts] add [title] nvarchar(200) not null
GO
