import { describe, expect, test } from 'vitest';
import { aggregateSettingList } from '@/core/utils/validate';
import { getOwnedProp } from '@/core/utils/object';
import { ElementDeclarationNode } from '@/core/types/nodes';
import type { Database } from '@/core/types/schemaJson';
import { interpret, parse } from '@tests/utils';

// Names that are Object.prototype keys must behave like any other custom name
const PROTOTYPE_NAMES = ['constructor', '__proto__'];

const ARCH_HEADER = `---
diagram_type: arch
---`;

function collectErrors (source: string) {
  return interpret(source).getErrors().map((e) => ({ code: e.code, diagnostic: e.diagnostic }));
}

// Compare errors for `name` against `foo` - they must match except for the key name in the message
function expectSameDiagnostics (makeInput: (k: string) => string, name: string) {
  const expected = collectErrors(makeInput('foo'))
    .map((d) => ({ ...d, diagnostic: d.diagnostic.replace("'foo'", `'${name}'`) }));
  expect(collectErrors(makeInput(name))).toEqual(expected);
}

// The key must be stored as an own property, same shape as `foo`
function expectOwnMetadata (makeInput: (k: string) => string, getHolder: (db: Database) => Record<string, unknown>, name: string, property = 'metadata') {
  const fooHolder = getHolder(interpret(makeInput('foo')).getValue() as Database);
  const nameHolder = getHolder(interpret(makeInput(name)).getValue() as Database);

  expect(Object.prototype.hasOwnProperty.call(nameHolder[property], name)).toBe(true);
  expect(Object.keys(nameHolder[property] as object)).toEqual([name]);
  expect(Object.getPrototypeOf(nameHolder[property])).toBe(Object.prototype);
  expect(Object.keys(nameHolder)).toEqual(Object.keys(fooHolder));
}

describe('[example] setting and metadata names that are Object.prototype keys', () => {
  describe.each(PROTOTYPE_NAMES)('%s', (name) => {
    test('column setting without value', () => {
      expectSameDiagnostics((k) => `Table t {
  id int [${k}]
}`, name);
    });

    test('column setting with value', () => {
      const make = (k: string) => `Table t {
  id int [${k}: 'x']
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.tables[0].fields[0], name);
    });

    test('table setting without value', () => {
      expectSameDiagnostics((k) => `Table t [${k}] {
  id int
}`, name);
    });

    test('table setting with value', () => {
      const make = (k: string) => `Table t [${k}: 'x'] {
  id int
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.tables[0], name);
    });

    test('tablegroup setting', () => {
      const make = (k: string) => `Table t { id int }
TableGroup g [${k}: 'x'] {
  t
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.tableGroups[0], name);
    });

    test('ref setting', () => {
      const make = (k: string) => `Table a { id int }
Table b { id int }
Ref: a.id > b.id [${k}: 'x']`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.refs[0], name);
    });

    test('dep setting', () => {
      const make = (k: string) => `Table a { id int }
Table b { id int }
Dep p [${k}: 'x'] {
  a -> b
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.deps[0], name);
    });

    test('note setting', () => {
      const make = (k: string) => `Note n [${k}: 'x'] {
  'hi'
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.notes[0], name);
    });

    test('enum element setting', () => {
      expectSameDiagnostics((k) => `Enum e {
  a [${k}: 'x']
}`, name);
    });

    test('index setting', () => {
      expectSameDiagnostics((k) => `Table t {
  id int
  indexes {
    id [${k}: 'x']
  }
}`, name);
    });

    test('table partial setting', () => {
      expectSameDiagnostics((k) => `TablePartial p [${k}: 'x'] {
  id int
}
Table t {
  ~p
}`, name);
    });

    test('table partial column setting', () => {
      const make = (k: string) => `TablePartial p {
  id int [${k}: 'x']
}
Table t {
  ~p
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.tablePartials[0].fields[0], name);
    });

    test('Metadata Table', () => {
      const make = (k: string) => `Table t { id int }
Metadata Table t {
  ${k}: 'x'
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.tables[0], name);
    });

    test('Metadata Column', () => {
      const make = (k: string) => `Table t { id int }
Metadata Column t.id {
  ${k}: 'x'
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.tables[0].fields[0], name);
    });

    test('Metadata Ref', () => {
      const make = (k: string) => `Table a { id int }
Table b { id int }
Ref r: a.id > b.id
Metadata Ref r {
  ${k}: 'x'
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.refs[0], name);
    });

    test('Metadata Dep', () => {
      const make = (k: string) => `Table a { id int }
Table b { id int }
Dep p {
  a -> b
}
Metadata Dep p {
  ${k}: 'x'
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.deps[0], name);
    });

    test('arch node setting', () => {
      const make = (k: string) => `${ARCH_HEADER}
Server api [${k}: 'x']`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.nodes![0], name);
    });

    test('arch group setting', () => {
      const make = (k: string) => `${ARCH_HEADER}
Server api
Group g [${k}: 'x'] { api }`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.groups![0], name);
    });

    test('arch Metadata block', () => {
      const make = (k: string) => `${ARCH_HEADER}
Server api
Metadata api {
  ${k}: 'x'
}`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.nodes![0], name);
    });

    test('arch link setting', () => {
      const make = (k: string) => `${ARCH_HEADER}
Server a
Server b
Link: a > b [${k}: 'x']`;
      expectSameDiagnostics(make, name);
      expectOwnMetadata(make, (db) => db.links![0], name, 'settings');
    });

    test('custom Project field', () => {
      const make = (key: string) => `Project p {
  ${key}: 'x'
}`;
      const foo = interpret(make('foo')).getValue()!.project as Record<string, unknown>;
      const project = interpret(make(name)).getValue()!.project as Record<string, unknown>;

      expectSameDiagnostics(make, name);
      expect(Object.prototype.hasOwnProperty.call(project, name)).toBe(true);
      expect(project[name]).toEqual(foo.foo);
      expect(Object.getPrototypeOf(project)).toBe(Object.prototype);
    });
  });

  test('aggregateSettingList groups a prototype-named setting as its own key', () => {
    const ast = parse(`Table t [constructor, constructor, __proto__] {
  id int
}`).getValue().ast;
    const table = ast.body[0] as ElementDeclarationNode;
    const settings = aggregateSettingList(table.attributeList).getValue();

    expect(Object.keys(settings).sort()).toEqual(['__proto__', 'constructor']);
    expect(getOwnedProp(settings, 'constructor')).toHaveLength(2);
    expect(getOwnedProp(settings, '__proto__')).toHaveLength(1);
  });

  test.each(PROTOTYPE_NAMES)('arch element keyword %s is reported like any unknown keyword', (name) => {
    const expected = collectErrors(`${ARCH_HEADER}
Foo api`).map((d) => ({ ...d, diagnostic: d.diagnostic.replaceAll('Foo', name) }));

    expect(expected).not.toEqual([]);
    expect(collectErrors(`${ARCH_HEADER}
${name} api`)).toEqual(expected);
  });

  test('a later Metadata block overrides inline metadata for a prototype-named key', () => {
    const db = interpret(`Table t [constructor: 'a', __proto__: 'b'] {
  id int
}
Metadata Table t {
  constructor: 'c'
  __proto__: 'd'
}`).getValue() as Database;

    const metadata = db.tables[0].metadata!;
    const valueOf = (key: string) => metadata[key].value;

    expect(Object.keys(metadata).sort()).toEqual(['__proto__', 'constructor']);
    expect(valueOf('constructor')).toBe('c');
    expect(valueOf('__proto__')).toBe('d');
    expect(Object.getPrototypeOf(metadata)).toBe(Object.prototype);
  });
});
