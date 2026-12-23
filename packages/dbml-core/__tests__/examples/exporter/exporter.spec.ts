import exporter from "../../../src/export";
import Parser from "../../../src/parse/Parser";
import { scanTestNames, getFileExtension } from "../testHelpers";
import { ExportFormat } from "../../../types/export";
import { readFileSync } from "fs";
import path from "path";
import { test, expect, describe } from "vitest";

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

describe("@dbml/core - exporter", () => {
  const runTest = async (
    fileName: string,
    testDir: string,
    format: ExportFormat,
  ) => {
    const fileExtension = getFileExtension(format);
    const input = readFileSync(
      path.resolve(__dirname, `./${testDir}/input/${fileName}.in.dbml`),
      { encoding: "utf8" },
    );
    const output = readFileSync(
      path.resolve(
        __dirname,
        `./${testDir}/output/${fileName}.out.${fileExtension}`,
      ),
      { encoding: "utf8" },
    );
    const res = exporter.export(input, format);

    // Exclude meaningless spaces from failing the tests
    expect(res.trim()).toBe(output.trim());
  };

  const spec = {
    mysql_exporter: "mysql",
    postgres_exporter: "postgres",
    mssql_exporter: "mssql",
    oracle_exporter: "oracle",
  } as const;

  for (const [exporter, type] of Object.entries(spec)) {
    test.each(scanTestNames(__dirname, `${exporter}/input`))(
      `${exporter}/%s`,
      async (name) => {
        await runTest(name, exporter, type);
      },
    );
  }
});

const EXPECTED_DBML_WITH_RECORDS = `Table "users" {
  "id" integer [pk]
  "name" varchar
}

Records users(id, name) {
  1, 'Alice'
  2, 'Bob'
}`;

const EXPECTED_DBML_WITHOUT_RECORDS = `Table "users" {
  "id" integer [pk]
  "name" varchar
}`;

const DBML_WITH_INACTIVE_REF = `
Table users {
  id integer [pk]
}
Table posts {
  user_id integer
}
Ref: posts.user_id > users.id [inactive]
`.trim();

const DBML_WITHOUT_INACTIVE_REF = `
Table users {
  id integer [pk]
}
Table posts {
  user_id integer
}
Ref: posts.user_id > users.id
`.trim();

const DBML_WITH_EXAMPLE_RECORDS = `
Table users {
  id integer [pk]
  name varchar
}

Records users(id, name) [example] {
  1, 'Alice'
  2, 'Bob'
}
`.trim();

const DBML_WITH_MIXED_RECORDS = `
Table users {
  id integer [pk]
  name varchar
}

Table posts {
  id integer [pk]
  title varchar
}

Records users(id, name) [example] {
  1, 'Alice'
}

Records posts(id, title) {
  1, 'First Post'
}
`.trim();

describe("@dbml/core - ref inactive setting", () => {
  test("exports inactive ref with inactive flag", () => {
    const res = exporter.export(DBML_WITH_INACTIVE_REF, "dbml");
    expect(res).toContain("[inactive]");
  });

  test("does not export inactive flag when setting absent", () => {
    const res = exporter.export(DBML_WITHOUT_INACTIVE_REF, "dbml");
    expect(res).not.toContain("inactive");
  });
});

describe("@dbml/core - optional ref operators", () => {
  describe("dbml exporter", () => {
    test("should export ref with operator -?", () => {
      const input = `
Table users { id integer [pk] }
Table posts { user_id integer [unique] }
Ref: posts.user_id -? users.id
      `.trim();
      const res = exporter.export(input, "dbml");
      expect(res.trim()).toBe(
        `Table "users" {
  "id" integer [pk]
}

Table "posts" {
  "user_id" integer [unique]
}

Ref:"posts"."user_id" -? "users"."id"`,
      );
    });

    test("should export ref with operator >? (no cardinality override for DBML sources)", () => {
      const input = `
Table users { id integer [pk] }
Table posts { user_id integer [not null] }
Ref: posts.user_id >? users.id
      `.trim();
      const res = exporter.export(input, "dbml");
      expect(res.trim()).toBe(
        `Table "users" {
  "id" integer [pk]
}

Table "posts" {
  "user_id" integer [not null]
}

Ref:"users"."id" ?< "posts"."user_id"`,
      );
    });

    test("should export ref with operator ?<?", () => {
      const input = `
Table users { id integer [pk] }
Table posts { user_id integer }
Ref: posts.user_id ?<? users.id
      `.trim();
      const res = exporter.export(input, "dbml");
      expect(res.trim()).toBe(
        `Table "users" {
  "id" integer [pk]
}

Table "posts" {
  "user_id" integer
}

Ref:"posts"."user_id" ?<? "users"."id"`,
      );
    });
  });

  describe("table partial refs", () => {
    test("should preserve optional ref from table partial (nullable FK)", () => {
      const input = `
TablePartial auditable {
  created_by int [ref: >? users.id]
}
Table users {
  id int [pk]
}
Table posts {
  id int [pk]
  ~auditable
}
      `.trim();
      const res = exporter.export(input, "dbml");
      // >? should export as ?< (flipped direction, optional on the one side)
      expect(res.trim()).toContain("?<");
      // Should NOT become many-to-many (<>)
      expect(res.trim()).not.toContain("<>");
    });

    test("should preserve required ref from table partial", () => {
      const input = `
TablePartial auditable {
  created_by int [ref: > users.id]
}
Table users {
  id int [pk]
}
Table posts {
  id int [pk]
  ~auditable
}
      `.trim();
      const res = exporter.export(input, "dbml");
      // > should export as < (flipped direction, required many-to-one)
      expect(res.trim()).toMatch(/"users"\."id" < "posts"\."created_by"/);
    });
  });

  describe("sql exporters", () => {
    test("mysql exporter should produce FK constraint for optional ref", () => {
      const input = `
Table users { id integer [pk] }
Table posts { user_id integer [not null] }
Ref: posts.user_id >? users.id
      `.trim();
      const res = exporter.export(input, "mysql");
      expect(res.trim()).toBe(
        `CREATE TABLE \`users\` (
  \`id\` integer PRIMARY KEY
);

CREATE TABLE \`posts\` (
  \`user_id\` integer NOT NULL
);

ALTER TABLE \`posts\` ADD FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`);`,
      );
    });

    test("postgres exporter should produce FK constraint for optional ref", () => {
      const input = `
Table users { id integer [pk] }
Table posts { user_id integer [not null] }
Ref: posts.user_id >? users.id
      `.trim();
      const res = exporter.export(input, "postgres");
      expect(res.trim()).toBe(
        `CREATE TABLE "users" (
  "id" integer PRIMARY KEY
);

CREATE TABLE "posts" (
  "user_id" integer NOT NULL
);

ALTER TABLE "posts" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;`,
      );
    });

    test("mssql exporter should produce FK constraint for optional ref", () => {
      const input = `
Table users { id integer [pk] }
Table posts { user_id integer [not null] }
Ref: posts.user_id >? users.id
      `.trim();
      const res = exporter.export(input, "mssql");
      expect(res.trim()).toBe(
        `CREATE TABLE [users] (
  [id] integer PRIMARY KEY
)
GO

CREATE TABLE [posts] (
  [user_id] integer NOT NULL
)
GO

ALTER TABLE [posts] ADD FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
GO`,
      );
    });
  });
});

describe("@dbml/core - records example flag", () => {
  test("exports example flag in DBML output", () => {
    const res = exporter.export(DBML_WITH_EXAMPLE_RECORDS, "dbml");
    expect(res).toContain("[example]");
    expect(res).toContain("Alice");
  });

  test("excludes example records from SQL output", () => {
    for (const format of ["mysql", "postgres", "mssql", "oracle"] as const) {
      const res = exporter.export(DBML_WITH_EXAMPLE_RECORDS, format);
      expect(res).not.toContain("INSERT");
      expect(res).not.toContain("Alice");
    }
  });

  test("exports only non-example records as SQL", () => {
    for (const format of ["mysql", "postgres", "mssql", "oracle"] as const) {
      const res = exporter.export(DBML_WITH_MIXED_RECORDS, format);
      expect(res).toContain("First Post");
      expect(res).not.toContain("Alice");
    }
  });

  test("preserves example flag in DBML roundtrip with mixed records", () => {
    const res = exporter.export(DBML_WITH_MIXED_RECORDS, "dbml");
    expect(res).toContain("[example]");
    expect(res).toContain("Alice");
    expect(res).toContain("First Post");
  });
});

describe("@dbml/core - exporter flags", () => {
  describe("includeRecords", () => {
    test("includes records by default", () => {
      const res = exporter.export(DBML_WITH_RECORDS, "dbml");
      expect(res.trim()).toBe(EXPECTED_DBML_WITH_RECORDS);
    });

    test("includes records when includeRecords is true", () => {
      const res = exporter.export(DBML_WITH_RECORDS, "dbml", {
        includeRecords: true,
      });
      expect(res.trim()).toBe(EXPECTED_DBML_WITH_RECORDS);
    });

    test("omits records when includeRecords is false", () => {
      const res = exporter.export(DBML_WITH_RECORDS, "dbml", {
        includeRecords: false,
      });
      expect(res.trim()).toBe(EXPECTED_DBML_WITHOUT_RECORDS);
    });
  });
});

describe("@dbml/core - exporter string defaults", () => {
  const dbml = "Table notes {\n  greeting varchar [default: 'Don\\'t panic']\n}";

  test.each(["postgres", "mysql", "mssql", "oracle"] as const)("%s doubles a quote in a default", (format) => {
    expect(exporter.export(dbml, format)).toContain("DEFAULT 'Don''t panic'");
  });

  test("dbml escapes a quote in a default", () => {
    expect(exporter.export(dbml, "dbml")).toContain("[default: 'Don\\'t panic']");
  });

  test("mysql escapes a backslash in a default", () => {
    const path = "Table t {\n  p varchar [default: 'C:\\\\temp']\n}";
    expect(exporter.export(path, "mysql")).toContain("DEFAULT 'C:\\\\temp'");
  });

  test.each(["postgres", "mysql", "mssql", "oracle"] as const)("%s doubles a quote in an enum value", (format) => {
    const withEnum = "Enum mood {\n  \"it's ok\"\n}\nTable t {\n  m mood\n}";
    expect(exporter.export(withEnum, format)).toContain("'it''s ok'");
  });
});

describe("@dbml/core - exporter index notes", () => {
  const exportIndex = (index: string) => exporter.export(
    `Table t {\n  a int\n  b int\n\n  indexes {\n    ${index}\n  }\n}`,
    "dbml",
  );

  test.each([
    ["a single setting", "a [note: 'only']", "only"],
    ["several settings", "b [unique, name: \"u\", note: 'x']", "x"],
    ["several columns", "(a, b) [note: 'both']", "both"],
    ["a backslash", "a [note: 'C:\\\\temp']", "C:\\temp"],
    ["a single quote", "a [note: \"it's\"]", "it's"],
    ["a newline", "a [note: '''one\ntwo''']", "one\ntwo"],
  ])("dbml keeps an index note with %s", (_, index, note) => {
    const res = exportIndex(index);
    const [exportedIndex] = new Parser().parse(res, "dbmlv2").schemas[0].tables[0].indexes;
    expect(exportedIndex.note).toBe(note);
  });

  test("dbml writes the index note after the other settings", () => {
    expect(exportIndex("b [note: 'x', name: \"u\", unique]")).toContain("    b [unique, name: \"u\", note: 'x']\n");
  });

  test("dbml adds no note to an index without one", () => {
    expect(exportIndex("b [unique, name: \"u\"]")).toContain("    b [unique, name: \"u\"]\n");
  });
});
