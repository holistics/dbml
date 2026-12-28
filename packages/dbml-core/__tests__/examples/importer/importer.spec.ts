import importer from '../../../src/import';
import Parser from '../../../src/parse/Parser';
import { scanTestNames, getFileExtension } from '../testHelpers';
import { ParseFormat } from '../../../types/parse/Parser';
import { readFileSync } from 'fs';
import path from 'path';
import { test, expect, describe } from 'vitest';

describe('@dbml/core - importer optional refs', () => {
  describe('postgres', () => {
    test('NOT NULL FK to PK', () => {
      const sql = `
        CREATE TABLE a (id int PRIMARY KEY);
        CREATE TABLE b (id int PRIMARY KEY, a_id int NOT NULL REFERENCES a(id));
      `;
      expect(importer.import(sql, 'postgres')).toContain('Ref:"a"."id" <? "b"."a_id"');
    });

    test('nullable FK to PK', () => {
      const sql = `
        CREATE TABLE a (id int PRIMARY KEY);
        CREATE TABLE b (id int PRIMARY KEY, a_id int REFERENCES a(id));
      `;
      expect(importer.import(sql, 'postgres')).toContain('Ref:"a"."id" ?<? "b"."a_id"');
    });

    test('NOT NULL FK to UNIQUE', () => {
      const sql = `
        CREATE TABLE a (id int PRIMARY KEY, code int UNIQUE NOT NULL);
        CREATE TABLE b (id int PRIMARY KEY, a_code int NOT NULL REFERENCES a(code));
      `;
      expect(importer.import(sql, 'postgres')).toContain('Ref:"a"."code" <? "b"."a_code"');
    });

    test('nullable FK to UNIQUE', () => {
      const sql = `
        CREATE TABLE a (id int PRIMARY KEY, code int UNIQUE NOT NULL);
        CREATE TABLE b (id int PRIMARY KEY, a_code int REFERENCES a(code));
      `;
      expect(importer.import(sql, 'postgres')).toContain('Ref:"a"."code" ?<? "b"."a_code"');
    });
  });

  describe('mysql', () => {
    test('NOT NULL FK to PK', () => {
      const sql = `
        CREATE TABLE a (id int PRIMARY KEY);
        CREATE TABLE b (id int PRIMARY KEY, a_id int NOT NULL, FOREIGN KEY (a_id) REFERENCES a(id));
      `;
      expect(importer.import(sql, 'mysql')).toContain('Ref:"a"."id" <? "b"."a_id"');
    });

    test('nullable FK to PK', () => {
      const sql = `
        CREATE TABLE a (id int PRIMARY KEY);
        CREATE TABLE b (id int PRIMARY KEY, a_id int, FOREIGN KEY (a_id) REFERENCES a(id));
      `;
      expect(importer.import(sql, 'mysql')).toContain('Ref:"a"."id" ?<? "b"."a_id"');
    });
  });
});

describe('@dbml/core - importer', () => {
  const runTest = async (fileName: string, testDir: string, format: ParseFormat) => {
    const fileExtension = getFileExtension(format);
    const input = readFileSync(path.resolve(__dirname, `./${testDir}/input/${fileName}.in.${fileExtension}`), { encoding: 'utf8' });
    const res = importer.import(input, format);
    const output = readFileSync(path.resolve(__dirname, `./${testDir}/output/${fileName}.out.dbml`), { encoding: 'utf8' });

    expect(res).toBe(output);
  };

  const spec = {
    json_importer: 'json',
    mysql_importer: 'mysql',
    postgres_importer: 'postgres',
    mssql_importer: 'mssql',
    snowflake_importer: 'snowflake',
    oracle_importer: 'oracle',
  } as const;

  for (const [importer, type] of Object.entries(spec)) {
    test.each(scanTestNames(__dirname, `${importer}/input`))(`${importer}/%s`, async (name) => {
      await runTest(name, importer, type);
    });
  }
});

describe('@dbml/core - importer string defaults', () => {
  test.each(['postgres', 'mysql', 'mssql'] as const)('%s keeps a quote in a default as one quote', (format) => {
    const sql = "CREATE TABLE notes (id int PRIMARY KEY, greeting varchar(20) DEFAULT 'Don''t panic');";
    expect(importer.import(sql, format)).toContain("[default: 'Don\\'t panic']");
  });

  test('postgres comment keeps a doubled quote once', () => {
    // SQL 'a''''b' is the string a''b (two single quotes), which in DBML triple-quoted note becomes '''a\'\' b'''
    const sql = "CREATE TABLE t (id int); COMMENT ON TABLE t IS 'a''''b';";
    expect(importer.import(sql, 'postgres')).toContain("Note: '''a\\'\\'b'''");
  });

  test('mysql decodes backslash escapes and charset introducers', () => {
    const sql = "CREATE TABLE t (a varchar(20) DEFAULT 'C:\\\\temp', b varchar(20) DEFAULT 'Don\\'t', c varchar(20) DEFAULT _utf8mb4'xxx');";
    const dbml = importer.import(sql, 'mysql');
    expect(dbml).toContain("[default: 'C:\\\\temp']");
    expect(dbml).toContain("[default: 'Don\\'t']");
    expect(dbml).toContain("[default: 'xxx']");
  });
});

describe('@dbml/core - importer expressions with quoted names', () => {
  test.each([
    ['column check', '`b` int CHECK (`b` > 0)'],
    ['table check', '`b` int, CHECK (`b` > `a`)'],
    ['default', '`b` int DEFAULT (`a` + 1)'],
    ['index', '`b` int, KEY `i` ((`a` + `b`))'],
  ])('mysql %s gives DBML that can be parsed again', (_, sql) => {
    const dbml = importer.import(`CREATE TABLE \`t\` (\`a\` int, ${sql});`, 'mysql');
    expect(() => Parser.parse(dbml, 'dbmlv2')).not.toThrow();
  });
});
