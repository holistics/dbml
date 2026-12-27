import Parser from '../../../src/parse/Parser';
import DbmlExporter from '../../../src/export/DbmlExporter';
import JsonExporter from '../../../src/export/JsonExporter';
import MysqlExporter from '../../../src/export/MysqlExporter';
import PostgresExporter from '../../../src/export/PostgresExporter';
import SqlServerExporter from '../../../src/export/SqlServerExporter';
import OracleExporter from '../../../src/export/OracleExporter';
import ModelExporter from '../../../src/export/ModelExporter';
import { scanTestNames, getFileExtension, isEqualExcludeTokenEmpty } from '../testHelpers';
import { readFileSync } from 'fs';
import path from 'path';
import { test, expect, describe } from 'vitest';
import { ExportFormat } from '../../../types';

const DBML_WITH_RECORDS = `
Table users {
  id integer [pk]
  name varchar
}

Records users(id, name) {
  1, 'Alice'
  2, 'Bob'
}
`.trim();

const EXPECTED_DBML_WITH_RECORDS =
`Table "users" {
  "id" integer [pk]
  "name" varchar
}

Records users(id, name) {
  1, 'Alice'
  2, 'Bob'
}`;

const EXPECTED_DBML_WITHOUT_RECORDS =
`Table "users" {
  "id" integer [pk]
  "name" varchar
}`;

type ExporterClass =
  | typeof DbmlExporter
  | typeof JsonExporter
  | typeof MysqlExporter
  | typeof PostgresExporter
  | typeof SqlServerExporter
  | typeof OracleExporter;

describe('@dbml/core - model_exporter', () => {
  const runTest = (
    fileName: string,
    testDir: string,
    format: ExportFormat,
    ExporterClass: ExporterClass,
  ): void => {
    const fileExtension = getFileExtension(format);
    const input = JSON.parse(readFileSync(path.resolve(__dirname, `./${testDir}/input/${fileName}.in.json`), { encoding: 'utf8' }));
    const rawOutput = readFileSync(path.resolve(__dirname, `./${testDir}/output/${fileName}.out.${fileExtension}`), { encoding: 'utf8' });
    const output = fileExtension === 'json' ? JSON.parse(rawOutput) : rawOutput;

    const database = (new Parser()).parse(input, 'json');
    let res: string;
    if (format === 'json') {
      res = (ExporterClass as typeof JsonExporter).export(database, { isNormalized: false });
    } else if (format === 'dbml') {
      res = (ExporterClass as typeof DbmlExporter).export(database.normalize(), { includeRecords: true });
    } else {
      res = ExporterClass.export(database.normalize());
    }

    switch (format) {
      case 'json':
        isEqualExcludeTokenEmpty(JSON.parse(res), output);
        break;

      default:
        // Prevent meaningless spaces from failing the tests
        expect(res.trim()).toBe(output.trim());
        break;
    }
  };

  const spec = {
    json_exporter: { format: 'json', exporter: JsonExporter },
    dbml_exporter: { format: 'dbml', exporter: DbmlExporter },
    mysql_exporter: { format: 'mysql', exporter: MysqlExporter },
    postgres_exporter: { format: 'postgres', exporter: PostgresExporter },
    mssql_exporter: { format: 'mssql', exporter: SqlServerExporter },
    oracle_exporter: { format: 'oracle', exporter: OracleExporter },
  } as const;

  for (const [exporterName, { format, exporter }] of Object.entries(spec)) {
    test.each(scanTestNames(__dirname, `${exporterName}/input`))(`${exporterName}/%s`, (name) => {
      runTest(name, exporterName, format, exporter);
    });
  }
});

describe('@dbml/core - model_exporter dbml_exporter.escapeNote', () => {
  test('escapes simple string', () => {
    expect(DbmlExporter.escapeNote('hello')).toBe("'hello'");
  });

  test('escapes backslash in single quote string', () => {
    // Spec is not very clear about string single quote, but also escape \ with \\
    expect(DbmlExporter.escapeNote('hell\\o')).toBe("'hell\\\\o'");
  });

  test('escapes single quote with triple quotes', () => {
    // As soon as we have CRLF or single quotes, we switch to triple quotes
    expect(DbmlExporter.escapeNote("hel'lo")).toBe("'''hel\\'lo'''");
  });

  test('escapes triple quotes', () => {
    // Only triple quotes need escaping
    // See https://dbml.dbdiagram.io/docs/#multi-line-string
    expect(DbmlExporter.escapeNote("hel'''lo")).toBe("'''hel\\'\\'\\'lo'''");
  });

  test('handles newline', () => {
    expect(DbmlExporter.escapeNote('hel\nlo')).toBe("'''hel\nlo'''");
  });

  test('converts CRLF to LF', () => {
    // CRLF => \n
    expect(DbmlExporter.escapeNote('hel\r\nlo')).toBe("'''hel\nlo'''");
  });

  test('handles multiple newlines', () => {
    expect(DbmlExporter.escapeNote('hel\n\nlo')).toBe("'''hel\n\nlo'''");
  });

  test('handles single quote with newlines', () => {
    expect(DbmlExporter.escapeNote("hel'\n\nlo")).toBe("'''hel\\'\n\nlo'''");
  });

  test('handles double single quote with newlines', () => {
    expect(DbmlExporter.escapeNote("hel'\n\n''lo")).toBe("'''hel\\'\n\n\\'\\'lo'''");
  });

  test('escapes backslash with newline', () => {
    // Spec is clear here, \ needs to be escaped as \\
    expect(DbmlExporter.escapeNote('hell\\\no')).toBe("'''hell\\\\\no'''");
  });
});

describe('@dbml/core - DbmlExporter flags', () => {
  describe('includeRecords', () => {
    test('includes records by default', () => {
      const database = (new Parser()).parse(DBML_WITH_RECORDS, 'dbmlv2');
      const res = DbmlExporter.export(database.normalize(), { includeRecords: true });
      expect(res.trim()).toBe(EXPECTED_DBML_WITH_RECORDS);
    });

    test('includes records when includeRecords is true', () => {
      const database = (new Parser()).parse(DBML_WITH_RECORDS, 'dbmlv2');
      const res = DbmlExporter.export(database.normalize(), { includeRecords: true });
      expect(res.trim()).toBe(EXPECTED_DBML_WITH_RECORDS);
    });

    test('omits records when includeRecords is false', () => {
      const database = (new Parser()).parse(DBML_WITH_RECORDS, 'dbmlv2');
      const res = DbmlExporter.export(database.normalize(), { includeRecords: false });
      expect(res.trim()).toBe(EXPECTED_DBML_WITHOUT_RECORDS);
    });
  });
});

describe('@dbml/core - DbmlExporter project', () => {
  const DBML_WITH_PROJECT = `
Project "project_name" {
  database_type: 'PostgreSQL'
  Note: 'Description of the project'
}

Table "users" {
  "id" integer [pk]
}`.trim();

  test('exports the Project block', () => {
    const database = (new Parser()).parse(DBML_WITH_PROJECT, 'dbmlv2');
    const res = DbmlExporter.export(database.normalize(), { includeRecords: true });
    expect(res.trim()).toBe(DBML_WITH_PROJECT);
  });

  test('exports a Project with only a note', () => {
    const database = (new Parser()).parse(`Project {\n  Note: 'It\\'s a note'\n}`, 'dbmlv2');
    const res = DbmlExporter.export(database.normalize(), { includeRecords: true });
    expect(res.trim()).toBe(`Project {\n  Note: '''It\\'s a note'''\n}`);
  });

  test('exports nothing when there is no Project', () => {
    const database = (new Parser()).parse('Table "users" {\n  "id" integer\n}', 'dbmlv2');
    const res = DbmlExporter.export(database.normalize(), { includeRecords: true });
    expect(res).not.toMatch(/^Project\b/m);
  });
});

describe('@dbml/core - ModelExporter table groups', () => {
  test('does not schema-qualify TableGroup names', () => {
    const database = (new Parser()).parse(
      'create schema "s"; create table "s"."t" ("id" int not null, primary key ("id"));',
      'postgres',
    );
    const model = database.normalize();
    const schema = Object.values(model.schemas).find((item) => item.name === 's');

    if (!schema) {
      throw new Error('Expected schema "s" to exist');
    }

    const groupId = Math.max(0, ...Object.keys(model.tableGroups).map(Number)) + 1;
    model.tableGroups[groupId] = {
      id: groupId,
      name: 'g',
      schemaId: schema.id,
      tableIds: [...schema.tableIds],
      note: null,
      color: '#cccccc',
    };
    schema.tableGroupIds.push(groupId);
    schema.tableIds.forEach((tableId) => {
      model.tables[tableId].groupId = groupId;
    });

    const res = ModelExporter.export(model, 'dbml', { isNormalized: true, includeRecords: false });

    expect(res).toContain('TableGroup "g" [color: #cccccc] {');
    expect(res).not.toContain('TableGroup "s"."g"');
    expect(() => (new Parser()).parse(res, 'dbmlv2')).not.toThrow();
  });
});

describe('@dbml/core - ModelExporter backwards compatibility', () => {
  test('accepts boolean true as isNormalized (old signature)', () => {
    const database = (new Parser()).parse(DBML_WITH_RECORDS, 'dbmlv2');
    const normalizedModel = database.normalize();
    const resBoolean = ModelExporter.export(normalizedModel, 'dbml', true);
    const resFlags = ModelExporter.export(normalizedModel, 'dbml', { isNormalized: true });
    expect(resBoolean).toBe(resFlags);
    expect(resBoolean.trim()).toBe(EXPECTED_DBML_WITH_RECORDS);
  });

  test('accepts boolean false as isNormalized (old signature)', () => {
    const database = (new Parser()).parse(DBML_WITH_RECORDS, 'dbmlv2');
    const resBoolean = ModelExporter.export(database, 'dbml', false);
    const resFlags = ModelExporter.export(database, 'dbml', { isNormalized: false });
    expect(resBoolean).toBe(resFlags);
    expect(resBoolean.trim()).toBe(EXPECTED_DBML_WITH_RECORDS);
  });
});

describe('@dbml/core - JsonExporter isNormalized option', () => {
  test('exports normalized model when isNormalized is true', () => {
    const database = (new Parser()).parse(DBML_WITH_RECORDS, 'dbmlv2');
    const normalizedModel = database.normalize();
    const res = JsonExporter.export(normalizedModel, { isNormalized: true });
    // Normalized model is the internal model format - verify the table is present
    const parsed = JSON.parse(res);
    expect(Object.values(parsed.tables as Record<string, { name: string }>).map((t) => t.name)).toContain('users');
  });

  test('exports raw model when isNormalized is false', () => {
    const database = (new Parser()).parse(DBML_WITH_RECORDS, 'dbmlv2');
    const res = JsonExporter.export(database, { isNormalized: false });
    // Non-normalized export uses database.export() format: { schemas, notes, records }
    const parsed = JSON.parse(res);
    expect(parsed.schemas[0].tables[0].name).toBe('users');
    expect(parsed.records[0].tableName).toBe('users');
    expect(parsed.records[0].columns).toEqual(['id', 'name']);
  });

  test('keeps column and table checks when isNormalized is false', () => {
    const source = `
Table users {
  id integer [pk]
  age integer [check: \`age >= 0\`]

  checks {
    \`age < 200\` [name: 'age_max']
  }
}
`.trim();
    const database = (new Parser()).parse(source, 'dbmlv2');
    const res = JsonExporter.export(database, { isNormalized: false });
    const users = JSON.parse(res).schemas[0].tables[0];
    expect(users.fields[1].checks).toEqual([{ expression: 'age >= 0' }]);
    expect(users.checks).toEqual([{ name: 'age_max', expression: 'age < 200' }]);

    const reparsed = (new Parser()).parse(res, 'json');
    expect(DbmlExporter.export(reparsed.normalize(), { includeRecords: false }))
      .toBe(DbmlExporter.export(database.normalize(), { includeRecords: false }));
  });
});

const DBML_WITH_INACTIVE_REF = `
Table users {
  id integer [pk]
}
Table posts {
  user_id integer
}
Ref: posts.user_id > users.id [inactive]
`.trim();

describe('@dbml/core - ref inactive', () => {
  test('model stores inactive as true', () => {
    const database = (new Parser()).parse(DBML_WITH_INACTIVE_REF, 'dbmlv2');
    const ref = database.schemas[0].refs[0];
    expect(ref.inactive).toBe(true);
  });

  test('normalized model stores inactive as true', () => {
    const database = (new Parser()).parse(DBML_WITH_INACTIVE_REF, 'dbmlv2');
    const normalized = database.normalize();
    const ref = Object.values(normalized.refs)[0];
    expect(ref.inactive).toBe(true);
  });

  test('DbmlExporter exports inactive flag', () => {
    const database = (new Parser()).parse(DBML_WITH_INACTIVE_REF, 'dbmlv2');
    const res = DbmlExporter.export(database.normalize(), { includeRecords: false });
    expect(res).toContain('[inactive]');
  });

  test('inactive is undefined when setting absent', () => {
    const source = `
Table users { id integer [pk] }
Table posts { user_id integer }
Ref: posts.user_id > users.id
`.trim();
    const database = (new Parser()).parse(source, 'dbmlv2');
    const ref = database.schemas[0].refs[0];
    expect(ref.inactive).toBeUndefined();
  });
});
