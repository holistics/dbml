import exporter from "../../../src/export";
import importer from "../../../src/import";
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

describe("@dbml/core - exporter quotes names in DBML", () => {
  const parse = (dbml: string) => new Parser().parse(dbml, "dbmlv2").schemas;

  test("quotes index columns that need it", () => {
    const res = importer.import(
      `CREATE TABLE t (id int, "first name" text, "order-id" int);
      CREATE INDEX i ON t ("first name");
      CREATE INDEX j ON t (id, "order-id" DESC);`,
      "postgres",
    );
    expect(res).toContain('    "first name" [name: "i"]\n');
    expect(res).toContain('    (id, "order-id" [desc]) [name: "j"]\n');

    const [table] = parse(res)[0].tables;
    expect(table.indexes.map((index) => index.columns.map((column) => column.value))).toEqual([["first name"], ["id", "order-id"]]);
  });

  test("quotes enum types and their schema when they need it", () => {
    const res = importer.import(
      `CREATE TYPE "my-type" AS ENUM ('a');
      CREATE TABLE t (id int, x "my-type", y numeric(10,2), z text[]);`,
      "postgres",
    );
    expect(res).toContain('  "x" "my-type"\n');
    expect(res).toContain('  "y" numeric(10,2)\n');
    expect(res).toContain('  "z" "text[]"\n');
    expect(parse(res)[0].tables[0].fields[1].type.type_name).toBe("my-type");

    const withSchema = 'Enum "my-app"."my-type" {\n  "a"\n}\n\nTable "my-app"."t" {\n  "x" "my-app"."my-type"\n}\n';
    expect(exporter.export(withSchema, "dbml")).toBe(withSchema);
  });

  test("escapes quotes in enum values, index names and check names", () => {
    const res = importer.import(
      `CREATE TYPE size AS ENUM ('5"', 'a\\b');
      CREATE TABLE t (id int, x size, CONSTRAINT "it's" CHECK (id > 0));`,
      "postgres",
    );
    const [schema] = parse(res);
    expect(schema.enums[0].values.map((value) => value.name)).toEqual(['5"', "a\\b"]);
    expect(schema.tables[0].checks[0].name).toBe("it's");
  });
});

describe("@dbml/core - exporter escapes the names of DBML elements", () => {
  test("escapes quotes and backslashes in table, column, ref and table group names", () => {
    const exported = exporter.export(`
Table "a\\"b" {
  "c\\"d" int [pk]
  "e\\\\f" int
}
Table "s\\"1"."t" {
  "id" int
}
Ref "r\\"1": "s\\"1"."t"."id" > "a\\"b"."c\\"d"
TableGroup "g\\"1" {
  "a\\"b"
}
`, "dbml");

    expect(exported).toBe(`Table "a\\"b" {
  "c\\"d" int [pk]
  "e\\\\f" int
}

TableGroup "g\\"1" {
  "a\\"b"
}

Ref "r\\"1":"a\\"b"."c\\"d" < "s\\"1"."t"."id"

Table "s\\"1"."t" {
  "id" int
}
`);

    const db = new Parser().parse(exported, "dbmlv2");
    const publicSchema = db.schemas.find((schema) => schema.name === "public")!;
    expect(publicSchema.tables[0].name).toBe('a"b');
    expect(publicSchema.tables[0].fields.map((field) => field.name)).toEqual(['c"d', "e\\f"]);
    expect(publicSchema.refs[0].name).toBe('r"1');
    expect(publicSchema.tableGroups[0].name).toBe('g"1');
    expect(db.schemas.map((schema) => schema.name)).toEqual(["public", 's"1']);
    expect(exporter.export(exported, "dbml")).toBe(exported);
  });

  test("escapes quotes in the project name and in enum names", () => {
    const exported = exporter.export(`
Project "p\\"1" {
  database_type: 'PostgreSQL'
}
Enum "e\\"1" {
  "x"
}
`, "dbml");

    const db = new Parser().parse(exported, "dbmlv2");
    expect(db.name).toBe('p"1');
    expect(db.schemas[0].enums[0].name).toBe('e"1');
  });

  test("escapes quotes in dep endpoints and metadata targets", () => {
    const exported = exporter.export(`
Table "a\\"b" {
  "c\\"d" int
}
Table t {
  id int
}
Dep: "a\\"b"."c\\"d" -> t.id
Metadata Table "a\\"b" {
  owner: 'x'
}
Metadata Column "a\\"b"."c\\"d" {
  owner: 'y'
}
`, "dbml");

    expect(exported).toBe(`Table "a\\"b" {
  "c\\"d" int
}

Table "t" {
  "id" int
}

Dep: "a\\"b"."c\\"d" -> "t"."id"

Metadata Table "a\\"b" {
  owner: 'x'
}

Metadata Column "a\\"b"."c\\"d" {
  owner: 'y'
}
`);
  });

  test("quotes sticky note names only when they need it", () => {
    const exported = exporter.export(`
Note "my note" {
  'one'
}
Note plain {
  'two'
}
`, "dbml");

    expect(exported).toBe(`Note "my note" {
  'one'
}

Note plain {
  'two'
}
`);

    const db = new Parser().parse(exported, "dbmlv2");
    expect(db.notes.map((note) => note.name)).toEqual(["my note", "plain"]);
  });
});

describe("@dbml/core - oracle exporter many-to-many unique table names", () => {
  test("avoids duplicate CREATE TABLE when junction table name already exists", () => {
    const input = `
Table users {
  id int [pk]
}

Table products {
  id int [pk]
}

Table users_products {
  id int [pk]
}

Ref: users.id <> products.id
`.trim();

    const exported = exporter.export(input, "oracle");
    expect(exported.match(/CREATE TABLE "users_products" \(/g)?.length).toBe(1);
    expect(exported).toContain('CREATE TABLE "users_products(1)" (');
    expect(exported).toContain('ALTER TABLE "users_products(1)" ADD FOREIGN KEY ("users_id") REFERENCES "users" ("id")');
    expect(exported).toContain('ALTER TABLE "users_products(1)" ADD FOREIGN KEY ("products_id") REFERENCES "products" ("id")');
  });

  test("tracks unique junction table names per schema", () => {
    const input = `
Table "s1"."users" {
  id int [pk]
  alt_id int [unique]
}

Table "s1"."products" {
  id int [pk]
}

Table "s1"."users_products" {
  id int [pk]
}

Ref: "s1"."users"."id" <> "s1"."products"."id"
Ref: "s1"."users"."alt_id" <> "s1"."products"."id"

Table "s2"."users" {
  id int [pk]
}

Table "s2"."products" {
  id int [pk]
}

Ref: "s2"."users"."id" <> "s2"."products"."id"
`.trim();

    const exported = exporter.export(input, "oracle");
    expect(exported.match(/CREATE TABLE "s1"\."users_products" \(/g)?.length).toBe(1);
    expect(exported).toContain('CREATE TABLE "s1"."users_products(1)" (');
    expect(exported).toContain('CREATE TABLE "s1"."users_products(2)" (');
    expect(exported).toContain('CREATE TABLE "s2"."users_products" (');
    expect(exported).not.toContain('CREATE TABLE "s2"."users_products(1)" (');
  });
});
