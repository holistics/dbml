import { describe, test, expect } from 'vitest';
import MySQLASTGen from '../../src/parse/ANTLR/ASTGeneration/mysql/MySQLASTGen';
import PostgresASTGen from '../../src/parse/ANTLR/ASTGeneration/postgres/PostgresASTGen';
import MssqlASTGen from '../../src/parse/ANTLR/ASTGeneration/mssql/MssqlASTGen';
import OracleSqlASTGen from '../../src/parse/ANTLR/ASTGeneration/oraclesql/OracleSQLASTGen';
import SnowflakeASTGen from '../../src/parse/ANTLR/ASTGeneration/snowflake/SnowflakeASTGen';
import { escapeString } from '@dbml/parse';
import exporter from '../../src/export';
import importer from '../../src/import';


describe('MySQLASTGen.quoteString / unquoteString', () => {
  test('plain string', () => {
    expect(MySQLASTGen.quoteString('hello')).toBe("'hello'");
  });

  test('empty string', () => {
    expect(MySQLASTGen.quoteString('')).toBe("''");
  });

  test('single quote is doubled', () => {
    expect(MySQLASTGen.quoteString("Don't")).toBe("'Don''t'");
  });

  test('backslash is escaped', () => {
    expect(MySQLASTGen.quoteString('C:\\temp')).toBe("'C:\\\\temp'");
  });

  test('newline is escaped', () => {
    expect(MySQLASTGen.quoteString('line1\nline2')).toBe("'line1\\nline2'");
  });

  test('tab is escaped', () => {
    expect(MySQLASTGen.quoteString('col1\tcol2')).toBe("'col1\\tcol2'");
  });

  test('carriage return is escaped', () => {
    expect(MySQLASTGen.quoteString('a\rb')).toBe("'a\\rb'");
  });

  test('null byte is escaped', () => {
    expect(MySQLASTGen.quoteString('a\0b')).toBe("'a\\0b'");
  });

  test('combined escapes', () => {
    expect(MySQLASTGen.quoteString("it's a\\path\n")).toBe("'it''s a\\\\path\\n'");
  });

  test('unquoteString decodes doubled quotes', () => {
    expect(MySQLASTGen.unquoteString("'Don''t'")).toBe("Don't");
  });

  test('unquoteString decodes backslash escapes', () => {
    expect(MySQLASTGen.unquoteString("'C:\\\\temp'")).toBe('C:\\temp');
    expect(MySQLASTGen.unquoteString("'line1\\nline2'")).toBe('line1\nline2');
    expect(MySQLASTGen.unquoteString("'col1\\tcol2'")).toBe('col1\tcol2');
    expect(MySQLASTGen.unquoteString("'a\\rb'")).toBe('a\rb');
    expect(MySQLASTGen.unquoteString("'a\\0b'")).toBe('a\0b');
  });

  test('unquoteString decodes charset prefix', () => {
    expect(MySQLASTGen.unquoteString("_utf8mb4'hello'")).toBe('hello');
    expect(MySQLASTGen.unquoteString("N'hello'")).toBe('hello');
  });

  test('unquoteString preserves LIKE wildcards', () => {
    expect(MySQLASTGen.unquoteString("'100\\%'")).toBe('100\\%');
    expect(MySQLASTGen.unquoteString("'name\\_id'")).toBe('name\\_id');
  });

  test('round-trip: unquoteString(quoteString(x)) === x', () => {
    const cases = [
      '',
      'hello',
      "Don't panic",
      'C:\\temp\\file.txt',
      'line1\nline2',
      'tab\there',
      'null\0byte',
      "it's a\\complex\nstring",
      'backslash at end\\',
      "quotes '' everywhere '",
    ];
    for (const input of cases) {
      expect(MySQLASTGen.unquoteString(MySQLASTGen.quoteString(input))).toBe(input);
    }
  });
});


describe('PostgresASTGen.quoteString / unquoteString', () => {
  test('plain string', () => {
    expect(PostgresASTGen.quoteString('hello')).toBe("'hello'");
  });

  test('empty string', () => {
    expect(PostgresASTGen.quoteString('')).toBe("''");
  });

  test('single quote is doubled', () => {
    expect(PostgresASTGen.quoteString("Don't")).toBe("'Don''t'");
  });

  test('backslash passes through (standard_conforming_strings)', () => {
    expect(PostgresASTGen.quoteString('C:\\temp')).toBe("'C:\\temp'");
  });

  test('unquoteString decodes doubled quotes', () => {
    expect(PostgresASTGen.unquoteString("'Don''t'")).toBe("Don't");
  });

  test('unquoteString on empty', () => {
    expect(PostgresASTGen.unquoteString("''")).toBe('');
  });

  test('round-trip: unquoteString(quoteString(x)) === x', () => {
    const cases = ['', 'hello', "Don't panic", "a''b", "quotes ' everywhere '"];
    for (const input of cases) {
      expect(PostgresASTGen.unquoteString(PostgresASTGen.quoteString(input))).toBe(input);
    }
  });
});


describe('MssqlASTGen.quoteString / unquoteString', () => {
  test('plain string', () => {
    expect(MssqlASTGen.quoteString('hello')).toBe("'hello'");
  });

  test('empty string', () => {
    expect(MssqlASTGen.quoteString('')).toBe("''");
  });

  test('single quote is doubled', () => {
    expect(MssqlASTGen.quoteString("Don't")).toBe("'Don''t'");
  });

  test('unquoteString decodes doubled quotes', () => {
    expect(MssqlASTGen.unquoteString("'Don''t'")).toBe("Don't");
  });

  test('unquoteString handles N prefix', () => {
    expect(MssqlASTGen.unquoteString("N'hello'")).toBe('hello');
    expect(MssqlASTGen.unquoteString("N'Don''t'")).toBe("Don't");
  });

  test('N prefix is added only when there are non-ASCII characters', () => {
    expect(MssqlASTGen.quoteString('日本')).toBe("N'日本'");
    expect(MssqlASTGen.quoteString('café')).toBe("N'café'");
    expect(MssqlASTGen.quoteString('😀')).toBe("N'😀'");
    expect(MssqlASTGen.quoteString("L'été")).toBe("N'L''été'");
    expect(MssqlASTGen.quoteString('tab\tline\n~')).toBe("'tab\tline\n~'");
  });

  test('non-ASCII strings survive an export and import', () => {
    const dbml = `Table "users" [note: '日本'] {
  "name" nvarchar(20) [default: 'L\\'été', note: '😀']
}`;
    const imported = importer.import(exporter.export(dbml, 'mssql'), 'mssql');
    expect(imported).toContain("[default: 'L\\'été', note: '😀']");
    expect(imported).toContain("Note: '日本'");
  });

  test('imported N strings keep the prefix when exported again', () => {
    const sql = `CREATE TABLE [t] ([a] nvarchar(20) DEFAULT N'abc', [b] nvarchar(20) DEFAULT N'日本');
GO
INSERT INTO [t] ([a], [b]) VALUES (N'abc', N'日本');`;
    const dbml = importer.import(sql, 'mssql');
    expect(dbml).toContain('"a" nvarchar(20) [default: `N\'abc\'`]');
    expect(dbml).toContain('"b" nvarchar(20) [default: \'日本\']');
    expect(exporter.export(dbml, 'mssql')).toContain("(N'abc', N'日本')");
  });

  test('round-trip: unquoteString(quoteString(x)) === x', () => {
    const cases = ['', 'hello', "Don't panic", "a''b", "L'été 日本"];
    for (const input of cases) {
      expect(MssqlASTGen.unquoteString(MssqlASTGen.quoteString(input))).toBe(input);
    }
  });
});


describe('OracleSqlASTGen.quoteString / unquoteString', () => {
  test('plain string', () => {
    expect(OracleSqlASTGen.quoteString('hello')).toBe("'hello'");
  });

  test('empty string', () => {
    expect(OracleSqlASTGen.quoteString('')).toBe("''");
  });

  test('single quote is doubled', () => {
    expect(OracleSqlASTGen.quoteString("Don't")).toBe("'Don''t'");
  });

  test('unquoteString decodes doubled quotes', () => {
    expect(OracleSqlASTGen.unquoteString("'Don''t'")).toBe("Don't");
  });

  test('unquote strips double-quote identifiers', () => {
    expect(OracleSqlASTGen.unquote('"my_table"')).toBe('my_table');
    expect(OracleSqlASTGen.unquote('"has""quote"')).toBe('has"quote');
  });

  test('unquote passes through unquoted identifiers', () => {
    expect(OracleSqlASTGen.unquote('my_table')).toBe('my_table');
  });

  test('round-trip: unquoteString(quoteString(x)) === x', () => {
    const cases = ['', 'hello', "Don't panic", "a''b"];
    for (const input of cases) {
      expect(OracleSqlASTGen.unquoteString(OracleSqlASTGen.quoteString(input))).toBe(input);
    }
  });
});


describe('SnowflakeASTGen.quoteString / unquoteString', () => {
  test('plain string', () => {
    expect(SnowflakeASTGen.quoteString('hello')).toBe("'hello'");
  });

  test('empty string', () => {
    expect(SnowflakeASTGen.quoteString('')).toBe("''");
  });

  test('single quote is doubled', () => {
    expect(SnowflakeASTGen.quoteString("Don't")).toBe("'Don''t'");
  });

  test('unquoteString decodes doubled quotes', () => {
    expect(SnowflakeASTGen.unquoteString("'Don''t'")).toBe("Don't");
  });

  test('round-trip: unquoteString(quoteString(x)) === x', () => {
    const cases = ['', 'hello', "Don't panic", "a''b"];
    for (const input of cases) {
      expect(SnowflakeASTGen.unquoteString(SnowflakeASTGen.quoteString(input))).toBe(input);
    }
  });
});


describe('escapeString options', () => {

  test('default escapes all quote types', () => {
    expect(escapeString(`a"b'c\`d`)).toBe(`a\\"b\\'c\\\`d`);
  });

  test("quote: \"'\" only escapes single quotes", () => {
    expect(escapeString(`a"b'c\`d`, { quote: "'" })).toBe(`a"b\\'c\`d`);
  });

  test('quote: \'"\' only escapes double quotes', () => {
    expect(escapeString(`a"b'c\`d`, { quote: '"' })).toBe(`a\\"b'c\`d`);
  });

  test("quote: \"'''\" keeps newlines, escapes single quotes", () => {
    expect(escapeString("line1\nline2's", { quote: "'''" })).toBe("line1\nline2\\'s");
  });

  test("quote: \"'''\" keeps carriage returns", () => {
    expect(escapeString("a\r\nb", { quote: "'''" })).toBe("a\r\nb");
  });

  test('no options escapes newlines', () => {
    expect(escapeString("a\nb")).toBe("a\\nb");
  });
});
