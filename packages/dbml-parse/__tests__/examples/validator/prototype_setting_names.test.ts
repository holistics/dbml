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

function expectMatchingErrors (actual: string, expected: string, name: string) {
  const expectedErrors = collectErrors(expected)
    .map((d) => ({ ...d, diagnostic: d.diagnostic.replace("'foo'", `'${name}'`) }));
  expect(collectErrors(actual)).toEqual(expectedErrors);
}

function expectOwnEntry (holder: Record<string, unknown>, name: string, property = 'metadata') {
  expect(Object.prototype.hasOwnProperty.call(holder[property], name)).toBe(true);
  expect(Object.keys(holder[property] as object)).toEqual([name]);
  expect(Object.getPrototypeOf(holder[property])).toBe(Object.prototype);
}

describe('[example] setting and metadata names that are Object.prototype keys', () => {
  describe.each(PROTOTYPE_NAMES)('%s', (name) => {
    test('column setting without value', () => {
      expectMatchingErrors(`Table t {
  id int [${name}]
}`, `Table t {
  id int [foo]
}`, name);
    });

    test('column setting with value', () => {
      expectMatchingErrors(`Table t {
  id int [${name}: 'x']
}`, `Table t {
  id int [foo: 'x']
}`, name);

      const db = interpret(`Table t {
  id int [${name}: 'x']
}`).getValue() as Database;
      expectOwnEntry(db.tables[0].fields[0], name);
    });

    test('table setting without value', () => {
      expectMatchingErrors(`Table t [${name}] {
  id int
}`, `Table t [foo] {
  id int
}`, name);
    });

    test('table setting with value', () => {
      expectMatchingErrors(`Table t [${name}: 'x'] {
  id int
}`, `Table t [foo: 'x'] {
  id int
}`, name);

      const db = interpret(`Table t [${name}: 'x'] {
  id int
}`).getValue() as Database;
      expectOwnEntry(db.tables[0], name);
    });

    test('tablegroup setting', () => {
      expectMatchingErrors(`Table t { id int }
TableGroup g [${name}: 'x'] {
  t
}`, `Table t { id int }
TableGroup g [foo: 'x'] {
  t
}`, name);

      const db = interpret(`Table t { id int }
TableGroup g [${name}: 'x'] {
  t
}`).getValue() as Database;
      expectOwnEntry(db.tableGroups[0], name);
    });

    test('ref setting', () => {
      expectMatchingErrors(`Table a { id int }
Table b { id int }
Ref: a.id > b.id [${name}: 'x']`, `Table a { id int }
Table b { id int }
Ref: a.id > b.id [foo: 'x']`, name);

      const db = interpret(`Table a { id int }
Table b { id int }
Ref: a.id > b.id [${name}: 'x']`).getValue() as Database;
      expectOwnEntry(db.refs[0], name);
    });

    test('dep setting', () => {
      expectMatchingErrors(`Table a { id int }
Table b { id int }
Dep p [${name}: 'x'] {
  a -> b
}`, `Table a { id int }
Table b { id int }
Dep p [foo: 'x'] {
  a -> b
}`, name);

      const db = interpret(`Table a { id int }
Table b { id int }
Dep p [${name}: 'x'] {
  a -> b
}`).getValue() as Database;
      expectOwnEntry(db.deps[0], name);
    });

    test('note setting', () => {
      expectMatchingErrors(`Note n [${name}: 'x'] {
  'hi'
}`, `Note n [foo: 'x'] {
  'hi'
}`, name);

      const db = interpret(`Note n [${name}: 'x'] {
  'hi'
}`).getValue() as Database;
      expectOwnEntry(db.notes[0], name);
    });

    test('enum element setting', () => {
      expectMatchingErrors(`Enum e {
  a [${name}: 'x']
}`, `Enum e {
  a [foo: 'x']
}`, name);
    });

    test('index setting', () => {
      expectMatchingErrors(`Table t {
  id int
  indexes {
    id [${name}: 'x']
  }
}`, `Table t {
  id int
  indexes {
    id [foo: 'x']
  }
}`, name);
    });

    test('table partial setting', () => {
      expectMatchingErrors(`TablePartial p [${name}: 'x'] {
  id int
}
Table t {
  ~p
}`, `TablePartial p [foo: 'x'] {
  id int
}
Table t {
  ~p
}`, name);
    });

    test('table partial column setting', () => {
      expectMatchingErrors(`TablePartial p {
  id int [${name}: 'x']
}
Table t {
  ~p
}`, `TablePartial p {
  id int [foo: 'x']
}
Table t {
  ~p
}`, name);

      const db = interpret(`TablePartial p {
  id int [${name}: 'x']
}
Table t {
  ~p
}`).getValue() as Database;
      expectOwnEntry(db.tablePartials[0].fields[0], name);
    });

    test('Metadata Table', () => {
      expectMatchingErrors(`Table t { id int }
Metadata Table t {
  ${name}: 'x'
}`, `Table t { id int }
Metadata Table t {
  foo: 'x'
}`, name);

      const db = interpret(`Table t { id int }
Metadata Table t {
  ${name}: 'x'
}`).getValue() as Database;
      expectOwnEntry(db.tables[0], name);
    });

    test('Metadata Column', () => {
      expectMatchingErrors(`Table t { id int }
Metadata Column t.id {
  ${name}: 'x'
}`, `Table t { id int }
Metadata Column t.id {
  foo: 'x'
}`, name);

      const db = interpret(`Table t { id int }
Metadata Column t.id {
  ${name}: 'x'
}`).getValue() as Database;
      expectOwnEntry(db.tables[0].fields[0], name);
    });

    test('Metadata Ref', () => {
      expectMatchingErrors(`Table a { id int }
Table b { id int }
Ref r: a.id > b.id
Metadata Ref r {
  ${name}: 'x'
}`, `Table a { id int }
Table b { id int }
Ref r: a.id > b.id
Metadata Ref r {
  foo: 'x'
}`, name);

      const db = interpret(`Table a { id int }
Table b { id int }
Ref r: a.id > b.id
Metadata Ref r {
  ${name}: 'x'
}`).getValue() as Database;
      expectOwnEntry(db.refs[0], name);
    });

    test('Metadata Dep', () => {
      expectMatchingErrors(`Table a { id int }
Table b { id int }
Dep p {
  a -> b
}
Metadata Dep p {
  ${name}: 'x'
}`, `Table a { id int }
Table b { id int }
Dep p {
  a -> b
}
Metadata Dep p {
  foo: 'x'
}`, name);

      const db = interpret(`Table a { id int }
Table b { id int }
Dep p {
  a -> b
}
Metadata Dep p {
  ${name}: 'x'
}`).getValue() as Database;
      expectOwnEntry(db.deps[0], name);
    });

    test('arch node setting', () => {
      expectMatchingErrors(`${ARCH_HEADER}
Server api [${name}: 'x']`, `${ARCH_HEADER}
Server api [foo: 'x']`, name);

      const db = interpret(`${ARCH_HEADER}
Server api [${name}: 'x']`).getValue() as Database;
      expectOwnEntry(db.nodes![0], name);
    });

    test('arch group setting', () => {
      expectMatchingErrors(`${ARCH_HEADER}
Server api
Group g [${name}: 'x'] { api }`, `${ARCH_HEADER}
Server api
Group g [foo: 'x'] { api }`, name);

      const db = interpret(`${ARCH_HEADER}
Server api
Group g [${name}: 'x'] { api }`).getValue() as Database;
      expectOwnEntry(db.groups![0], name);
    });

    test('arch Metadata block', () => {
      expectMatchingErrors(`${ARCH_HEADER}
Server api
Metadata api {
  ${name}: 'x'
}`, `${ARCH_HEADER}
Server api
Metadata api {
  foo: 'x'
}`, name);

      const db = interpret(`${ARCH_HEADER}
Server api
Metadata api {
  ${name}: 'x'
}`).getValue() as Database;
      expectOwnEntry(db.nodes![0], name);
    });

    test('arch link setting', () => {
      expectMatchingErrors(`${ARCH_HEADER}
Server a
Server b
Link: a > b [${name}: 'x']`, `${ARCH_HEADER}
Server a
Server b
Link: a > b [foo: 'x']`, name);

      const db = interpret(`${ARCH_HEADER}
Server a
Server b
Link: a > b [${name}: 'x']`).getValue() as Database;
      expectOwnEntry(db.links![0], name, 'settings');
    });

    test('custom Project field', () => {
      expectMatchingErrors(`Project p {
  ${name}: 'x'
}`, `Project p {
  foo: 'x'
}`, name);

      const project = interpret(`Project p {
  ${name}: 'x'
}`).getValue()!.project as Record<string, unknown>;
      const fooProject = interpret(`Project p {
  foo: 'x'
}`).getValue()!.project as Record<string, unknown>;

      expect(Object.prototype.hasOwnProperty.call(project, name)).toBe(true);
      expect(project[name]).toEqual(fooProject.foo);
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
