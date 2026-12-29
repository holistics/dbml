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

function expectSameDiagnostics (makeInput: (k: string) => string, name: string) {
  const expected = collectErrors(makeInput('foo'))
    .map((d) => ({ ...d, diagnostic: d.diagnostic.replace("'foo'", `'${name}'`) }));
  expect(collectErrors(makeInput(name))).toEqual(expected);
}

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
      const makeInput = (k: string) => `Table t {
  id int [${k}]
}`;
      expectSameDiagnostics(makeInput, name);
    });

    test('column setting with value', () => {
      const makeInput = (k: string) => `Table t {
  id int [${k}: 'x']
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.tables[0].fields[0], name);
    });

    test('table setting without value', () => {
      const makeInput = (k: string) => `Table t [${k}] {
  id int
}`;
      expectSameDiagnostics(makeInput, name);
    });

    test('table setting with value', () => {
      const makeInput = (k: string) => `Table t [${k}: 'x'] {
  id int
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.tables[0], name);
    });

    test('tablegroup setting', () => {
      const makeInput = (k: string) => `Table t { id int }
TableGroup g [${k}: 'x'] {
  t
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.tableGroups[0], name);
    });

    test('ref setting', () => {
      const makeInput = (k: string) => `Table a { id int }
Table b { id int }
Ref: a.id > b.id [${k}: 'x']`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.refs[0], name);
    });

    test('dep setting', () => {
      const makeInput = (k: string) => `Table a { id int }
Table b { id int }
Dep p [${k}: 'x'] {
  a -> b
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.deps[0], name);
    });

    test('note setting', () => {
      const makeInput = (k: string) => `Note n [${k}: 'x'] {
  'hi'
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.notes[0], name);
    });

    test('enum element setting', () => {
      const makeInput = (k: string) => `Enum e {
  a [${k}: 'x']
}`;
      expectSameDiagnostics(makeInput, name);
    });

    test('index setting', () => {
      const makeInput = (k: string) => `Table t {
  id int
  indexes {
    id [${k}: 'x']
  }
}`;
      expectSameDiagnostics(makeInput, name);
    });

    test('table partial setting', () => {
      const makeInput = (k: string) => `TablePartial p [${k}: 'x'] {
  id int
}
Table t {
  ~p
}`;
      expectSameDiagnostics(makeInput, name);
    });

    test('table partial column setting', () => {
      const makeInput = (k: string) => `TablePartial p {
  id int [${k}: 'x']
}
Table t {
  ~p
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.tablePartials[0].fields[0], name);
    });

    test('Metadata Table', () => {
      const makeInput = (k: string) => `Table t { id int }
Metadata Table t {
  ${k}: 'x'
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.tables[0], name);
    });

    test('Metadata Column', () => {
      const makeInput = (k: string) => `Table t { id int }
Metadata Column t.id {
  ${k}: 'x'
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.tables[0].fields[0], name);
    });

    test('Metadata Ref', () => {
      const makeInput = (k: string) => `Table a { id int }
Table b { id int }
Ref r: a.id > b.id
Metadata Ref r {
  ${k}: 'x'
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.refs[0], name);
    });

    test('Metadata Dep', () => {
      const makeInput = (k: string) => `Table a { id int }
Table b { id int }
Dep p {
  a -> b
}
Metadata Dep p {
  ${k}: 'x'
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.deps[0], name);
    });

    test('arch node setting', () => {
      const makeInput = (k: string) => `${ARCH_HEADER}
Server api [${k}: 'x']`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.nodes![0], name);
    });

    test('arch group setting', () => {
      const makeInput = (k: string) => `${ARCH_HEADER}
Server api
Group g [${k}: 'x'] { api }`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.groups![0], name);
    });

    test('arch Metadata block', () => {
      const makeInput = (k: string) => `${ARCH_HEADER}
Server api
Metadata api {
  ${k}: 'x'
}`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.nodes![0], name);
    });

    test('arch link setting', () => {
      const makeInput = (k: string) => `${ARCH_HEADER}
Server a
Server b
Link: a > b [${k}: 'x']`;
      expectSameDiagnostics(makeInput, name);
      expectOwnMetadata(makeInput, (db) => db.links![0], name, 'settings');
    });

    test('custom Project field', () => {
      const makeInput = (key: string) => `Project p {
  ${key}: 'x'
}`;
      const foo = interpret(makeInput('foo')).getValue()!.project as Record<string, unknown>;
      const project = interpret(makeInput(name)).getValue()!.project as Record<string, unknown>;

      expectSameDiagnostics(makeInput, name);
      expect(Object.prototype.hasOwnProperty.call(project, name)).toBe(true);
      expect(project[name]).toEqual(foo.foo);
      expect(Object.getPrototypeOf(project)).toBe(Object.prototype);
    });
  });

  test('aggregateSettingList groups a prototype-named setting as its own key', () => {
    const input = `Table t [constructor, constructor, __proto__] {
  id int
}`;
    const ast = parse(input).getValue().ast;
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
