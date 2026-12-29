import { describe, test, expect, beforeAll } from 'vitest';
import Parser from '../../../src/parse/Parser';
import Database from '../../../src/model_structure/database';
import exporter from '../../../src/export';
import type { CustomMetadata } from '@dbml/parse';
import { Table } from '../../../types/model_structure';

const DBML = `
Table users {
  id int [pk]
  name varchar
}

Table sales.orders {
  id int [pk]
}

TableGroup g1 {
  users
}

Metadata Table users {
  owner: 'scott'
  note: 'scott is the owner'
}

Metadata Table users {
  note: 'this will override'
  color: #aaa
}

Metadata Column users.id {
  pii: true
  masking: 'partial'
}

Metadata TableGroup g1 {
  team: 'data'
  color: #aaa
}
`;

// Strip metadata entries ({ value, type, token }) down to their values
function excludeMetadataValueToken (metadata?: CustomMetadata) {
  return metadata && Object.fromEntries(Object.entries(metadata).map(([key, entry]) => [key, { value: entry.value, type: entry.type }]));
}

function parse (dbml: string): Database {
  return (new Parser()).parse(dbml, 'dbmlv2');
}

describe('@dbml/core - metadata element', () => {
  let database: Database;

  beforeAll(() => {
    database = parse(DBML);
  });

  test('attaches merged table metadata', () => {
    const schema = database.schemas.find((s) => s.name === 'public');
    const users = schema!.tables.find((t) => t.name === 'users');
    expect(users?.note).toBe('this will override');
    expect(excludeMetadataValueToken(users!.metadata)).toEqual({
      owner: { value: 'scott', type: 'string' },
      color: { value: '#aaa', type: 'color' },
    });
  });

  test('attaches metadata to a Column', () => {
    const schema = database.schemas.find((s) => s.name === 'public');
    const users = schema!.tables.find((t) => t.name === 'users');
    const idField = users!.fields.find((f) => f.name === 'id');
    expect(excludeMetadataValueToken(idField!.metadata)).toEqual({
      pii: { value: true, type: 'bool' },
      masking: { value: 'partial', type: 'string' },
    });
  });

  test('attaches metadata to a TableGroup', () => {
    const schema = database.schemas.find((s) => s.name === 'public');
    const g1 = schema!.tableGroups.find((tg) => tg.name === 'g1');
    expect(excludeMetadataValueToken(g1!.metadata)).toEqual({
      team: { value: 'data', type: 'string' },
    });
  });

  test('normalize() exposes merged metadata on each element', () => {
    const model = database.normalize();

    const usersId = (Object.values(model.tables).find((t: any) => t.name === 'users')! as Table).id;
    expect(model.tables[usersId]?.note).toBe('this will override');
    expect(excludeMetadataValueToken(model.tables[usersId].metadata)).toEqual({
      owner: { value: 'scott', type: 'string' },
      color: { value: '#aaa', type: 'color' },
    });
  });

  test('export() round-trips merged metadata onto tables', () => {
    const out = database.export() as any;
    const publicSchema = out.schemas.find((s: any) => s.name === 'public');
    const users = publicSchema.tables.find((t: any) => t.name === 'users');
    expect(users.note).toBe('this will override');
    expect(excludeMetadataValueToken(users.metadata)).toEqual({
      owner: { value: 'scott', type: 'string' },
      color: { value: '#aaa', type: 'color' },
    });
  });

  test('throws when metadata targets a non-existent element', () => {
    expect(() => parse(`
      Table users { id int }
      Metadata Table public.ghost { owner: 'x' }
    `)).toThrow();
  });
});

const METADATA_DBML = `
Table users {
  id int [pk]
  name varchar
}

TableGroup g1 {
  users
}

Note overview {
  'a top-level note'
}

Metadata Table users {
  owner: 'scott'
  note: 'promoted, not custom'
  headercolor: #123456
}

Metadata Column users.id {
  pii: 'true'
  masking: 'partial'
}

Metadata TableGroup g1 {
  team: 'data'
  color: #aaa
}

Metadata Note overview {
  author: 'docs'
}
`.trim();

test('@dbml/core - exporter metadata blocks', () => {
  const out = exporter.export(METADATA_DBML, 'dbml');
  expect(out).toEqual(`Table "users" [headerColor: #123456] {
  "id" int [pk]
  "name" varchar
  Note: 'promoted, not custom'
}

TableGroup "g1" [color: #aaa] {
  "users"
}

Note overview {
  'a top-level note'
}

Metadata Table "users" {
  owner: 'scott'
}

Metadata Column "users"."id" {
  pii: 'true'
  masking: 'partial'
}

Metadata TableGroup "g1" {
  team: 'data'
}

Metadata Note overview {
  author: 'docs'
}
`)
});

test('@dbml/core - exporter metadata blocks with number and boolean values', () => {
  const dbml = `
Table users {
  id int [pk, rank: 3, pii: true]
}

Metadata Table users {
  count: 42
  ratio: 1.5
  active: false
  owner: 'scott'
}
`.trim();

  const database = parse(dbml)

  const users = database.schemas[0].tables[0];
  expect(excludeMetadataValueToken(users.metadata)).toEqual({
    count: { value: 42, type: 'number' },
    ratio: { value: 1.5, type: 'number' },
    active: { value: false, type: 'bool' },
    owner: { value: 'scott', type: 'string' },
  });
  expect(excludeMetadataValueToken(users.fields[0].metadata)).toEqual({
    rank: { value: 3, type: 'number' },
    pii: { value: true, type: 'bool' },
  });

  const out = exporter.export(dbml, 'dbml');
  expect(out).toContain(`Metadata Table "users" {
  count: 42
  ratio: 1.5
  active: false
  owner: 'scott'
}`);
  expect(out).toContain(`Metadata Column "users"."id" {
  rank: 3
  pii: true
}`);

  // Exported DBML re-parses to the same typed values
  const reparsed = parse(out)
  expect(excludeMetadataValueToken(reparsed.schemas[0].tables[0].metadata)).toEqual(excludeMetadataValueToken(users.metadata));
  expect(excludeMetadataValueToken(reparsed.schemas[0].tables[0].fields[0].metadata)).toEqual({
    rank: { value: 3, type: 'number' },
    pii: { value: true, type: 'bool' },
  });
});

test('@dbml/core - exporter metadata blocks with signed number values', () => {
  const dbml = `
Table users {
  id int [rank: -3, weight: +2]
}

Metadata Table users {
  offset: -1
  boost: +5
  delta: -1.5
}
`.trim();

  const database = parse(dbml)
  const users = database.schemas[0].tables[0];
  expect(excludeMetadataValueToken(users.metadata)).toEqual({
    offset: { value: -1, type: 'number' },
    boost: { value: 5, type: 'number' },
    delta: { value: -1.5, type: 'number' },
  });
  expect(excludeMetadataValueToken(users.fields[0].metadata)).toEqual({
    rank: { value: -3, type: 'number' },
    weight: { value: 2, type: 'number' },
  });

  // A redundant `+` is not preserved: values are exported as plain numbers
  const out = exporter.export(dbml, 'dbml');
  expect(out).toContain(`Metadata Table "users" {
  offset: -1
  boost: 5
  delta: -1.5
}`);
  expect(out).toContain(`Metadata Column "users"."id" {
  rank: -3
  weight: 2
}`);

  const reparsed = parse(out)
  expect(excludeMetadataValueToken(reparsed.schemas[0].tables[0].metadata)).toEqual(excludeMetadataValueToken(users.metadata));
  expect(excludeMetadataValueToken(reparsed.schemas[0].tables[0].fields[0].metadata)).toEqual({
    rank: { value: -3, type: 'number' },
    weight: { value: 2, type: 'number' },
  });
});

test('@dbml/core - exporter metadata blocks keep color values unquoted', () => {
  const dbml = `
Table users {
  id int [accent: #abc]
}

Metadata Table users {
  accent: #00ff00
  label: '#00ff00'
}
`.trim();

  const database = parse(dbml)
  const users = database.schemas[0].tables[0];
  expect(users.metadata.accent).toMatchObject({ value: '#00ff00', type: 'color' });
  expect(users.metadata.label).toMatchObject({ value: '#00ff00', type: 'string' });

  const out = exporter.export(dbml, 'dbml');
  expect(out).toContain(`Metadata Table "users" {
  accent: #00ff00
  label: '#00ff00'
}`);
  expect(out).toContain(`Metadata Column "users"."id" {
  accent: #abc
}`);

  const reparsed = parse(out).schemas[0].tables[0];
  expect(reparsed.metadata.accent).toMatchObject({ value: '#00ff00', type: 'color' });
  expect(reparsed.metadata.label).toMatchObject({ value: '#00ff00', type: 'string' });
});
const REF_METADATA_DBML = `
Table users {
  id int [pk]
}

Table posts {
  id int [pk]
  user_id int
  author_id int
}

Ref user_posts: posts.user_id > users.id [delete: cascade, color: #111111, owner: 'inline']
Ref: posts.author_id > users.id [inactive, team: 'data']

Metadata Ref user_posts {
  color: #e67e22
  owner: 'block'
}
`.trim();

describe('@dbml/core - Ref metadata', () => {
  test('the Ref model carries merged metadata and the promoted color', () => {
    const database = parse(REF_METADATA_DBML);
    const refs = database.schemas.find((s) => s.name === 'public')!.refs;
    const named = refs.find((r) => r.name === 'user_posts')!;
    const unnamed = refs.find((r) => !r.name)!;
    expect(named.color).toBe('#e67e22');
    expect(excludeMetadataValueToken(named.metadata)).toEqual({
      owner: { value:'block', type: 'string' },
    });
    expect(excludeMetadataValueToken(unnamed.metadata)).toEqual({
      team: { value:'data', type: 'string' },
    });

    const model = database.normalize();
    expect(excludeMetadataValueToken(model.refs[named.id!].metadata)).toEqual({
      owner: { value: 'block', type: 'string' },
    });
    expect(model.refs[named.id!].color).toBe('#e67e22');

    const out = database.export() as any;
    const exportedRefs = out.schemas.find((s: any) => s.name === 'public').refs;
    expect(excludeMetadataValueToken(exportedRefs.find((r: any) => r.name === 'user_posts').metadata)).toEqual({
      owner: { value: 'block', type: 'string' },
    });
  });

  test('the DBML exporter writes ref color and custom metadata inline', () => {
    const out = exporter.export(REF_METADATA_DBML, 'dbml');
    expect(out).toContain(`Ref "user_posts":"users"."id" < "posts"."user_id" [delete: cascade, color: #e67e22, owner: 'block']`);
    expect(out).toContain(`Ref:"users"."id" < "posts"."author_id" [inactive, team: 'data']`);
    expect(out).not.toContain('Metadata Ref');
  });

  test('exported DBML round-trips ref color and metadata', () => {
    const exported = exporter.export(REF_METADATA_DBML, 'dbml');
    const refs = parse(exported).schemas.find((s) => s.name === 'public')!.refs;
    const named = refs.find((r) => r.name === 'user_posts')!;
    const unnamed = refs.find((r) => !r.name)!;
    expect(named.color).toBe('#e67e22');
    expect(excludeMetadataValueToken(named.metadata)).toEqual({
      owner: { value:'block', type: 'string' },
    });
    expect(named.onDelete).toBe('cascade');
    expect(unnamed.inactive).toBe(true);
    expect(excludeMetadataValueToken(unnamed.metadata)).toEqual({
      team: { value:'data', type: 'string' },
    });
  });

  const REF_NOTE_DBML = `
Table users {
  id int [pk]
}

Table posts {
  id int [pk]
  user_id int
  author_id int
}

Ref user_posts: posts.user_id > users.id [note: 'inline note']
Ref: posts.author_id > users.id [note: 'it\\'s the author']

Metadata Ref user_posts {
  note: 'block note'
}
`.trim();

  test('the DBML exporter writes the ref note inline', () => {
    const out = exporter.export(REF_NOTE_DBML, 'dbml');
    expect(out).toContain(`Ref "user_posts":"users"."id" < "posts"."user_id" [note: 'block note']`);
    expect(out).toContain(`Ref:"users"."id" < "posts"."author_id" [note: '''it\\'s the author''']`);
  });

  test('exported DBML round-trips the ref note', () => {
    const exported = exporter.export(REF_NOTE_DBML, 'dbml');
    const refs = parse(exported).schemas.find((s) => s.name === 'public')!.refs;
    expect(refs.find((r) => r.name === 'user_posts')!.note).toBe('block note');
    expect(refs.find((r) => !r.name)!.note).toBe('it\'s the author');
  });
});

const DEP_METADATA_DBML = `
Table raw_orders {
  id int [pk]
}

Table stg_orders {
  id int [pk]
}

Table fct_orders {
  id int [pk]
}

Dep orders_pipeline {
  raw_orders -> stg_orders
  owner: 'inline'
  color: #111111
}

Dep nightly: stg_orders -> fct_orders

Metadata Dep orders_pipeline {
  color: #e67e22
  note: 'Nightly'
  owner: 'block'
}
`.trim();

describe('@dbml/core - Dep metadata', () => {
  test('the Dep model carries merged metadata and the promoted color and note', () => {
    const database = parse(DEP_METADATA_DBML);
    const deps = database.schemas.find((s) => s.name === 'public')!.deps;
    const named = deps.find((d) => d.name === 'orders_pipeline')!;
    expect(named.color).toBe('#e67e22');
    expect(named.note).toBe('Nightly');
    expect(excludeMetadataValueToken(named.metadata)).toEqual({ owner: { value: 'block', type: 'string' } });

    const model = database.normalize();
    expect(model.deps[named.id].color).toBe('#e67e22');
    expect(excludeMetadataValueToken(model.deps[named.id].metadata)).toEqual({ owner: { value: 'block', type: 'string' } });
  });

  test('the DBML exporter writes the dep name, color and merged metadata inline', () => {
    const out = exporter.export(DEP_METADATA_DBML, 'dbml');
    expect(out).toContain(`Dep "orders_pipeline" {
  "raw_orders" -> "stg_orders"

  note: 'Nightly'
  color: #e67e22
  owner: 'block'
}`);
    expect(out).toContain('Dep "nightly": "stg_orders" -> "fct_orders"');
    expect(out).not.toContain('Metadata Dep');
  });

  test('exported DBML round-trips a named dep', () => {
    const exported = exporter.export(DEP_METADATA_DBML, 'dbml');
    const deps = parse(exported).schemas.find((s) => s.name === 'public')!.deps;
    const named = deps.find((d) => d.name === 'orders_pipeline')!;
    expect(named.color).toBe('#e67e22');
    expect(named.note).toBe('Nightly');
    expect(excludeMetadataValueToken(named.metadata)).toEqual({ owner: { value: 'block', type: 'string' } });
    expect(deps.find((d) => d.name === 'nightly')).toBeDefined();
  });
});

test('@dbml/core - exporter writes multi-word Dep keys into the header settings list', () => {
  const dbml = `
Table a { id int }
Table b { id int }

Dep pipeline {
  a -> b [data owner: 'x']
  owner: 'y'
}

Dep: b -> a [run mode: 'nightly']
`.trim();

  const out = exporter.export(dbml, 'dbml');
  expect(out).toContain(`Dep "pipeline" [data owner: 'x'] {
  "a" -> "b"

  owner: 'y'
}`);
  expect(out).toContain(`Dep [run mode: 'nightly'] {
  "b" -> "a"
}`);

  // Exported DBML re-parses to the same metadata
  const deps = parse(out).schemas[0].deps;
  expect(excludeMetadataValueToken(deps[0].metadata)).toEqual({
    'data owner': { value: 'x', type: 'string' },
    owner: { value: 'y', type: 'string' },
  });
  expect(excludeMetadataValueToken(deps[1].metadata)).toEqual({ 'run mode': { value: 'nightly', type: 'string' } });
});

// Object.prototype keys must behave like any other custom name
describe('@dbml/core - setting names that are Object.prototype keys', () => {
  const collectParseErrors = (dbml: string): string[] => {
    try {
      parse(dbml);
    } catch (error: any) {
      expect(error).not.toBeInstanceOf(TypeError);
      return error.diags.map((diag: { message: string }) => diag.message);
    }
    return [];
  };

  test.each(['constructor', '__proto__'])('%s', (name) => {
    const makeColumnSetting = (key: string) => `Table t {
  id int [${key}]
}
`;
    expect(collectParseErrors(makeColumnSetting(name))).toEqual(collectParseErrors(makeColumnSetting('foo')).map((m) => m.replace("'foo'", `'${name}'`)));

    const database = parse(`Table t [${name}: 'a'] {
  id int [${name}: 'b']
}
`);
    const table = database.schemas[0].tables[0];
    expect(excludeMetadataValueToken(table.metadata)).toEqual({ [name]: { value: 'a', type: 'string' } });
    expect(excludeMetadataValueToken(table.fields[0].metadata)).toEqual({ [name]: { value: 'b', type: 'string' } });
    expect(Object.getPrototypeOf(table.metadata)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(table.fields[0].metadata)).toBe(Object.prototype);

    const normalized = database.normalize();
    expect(Object.keys(Object.values(normalized.tables)[0].metadata)).toEqual([name]);

    const exported = exporter.export(`Table t [${name}: 'a'] {
  id int [${name}: 'b']
}
`, 'dbml');
    expect(exported).toContain(`Metadata Table "t" {
  ${name}: 'a'
}`);
    expect(exported).toContain(`Metadata Column "t"."id" {
  ${name}: 'b'
}`);
  });
});
