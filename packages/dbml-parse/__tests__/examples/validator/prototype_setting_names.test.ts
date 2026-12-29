import { describe, expect, test } from 'vitest';
import { aggregateSettingList } from '@/core/utils/validate';
import { getOwnedProp } from '@/core/utils/object';
import { ElementDeclarationNode } from '@/core/types/nodes';
import type { Database } from '@/core/types/schemaJson';
import { interpret, parse } from '@tests/utils';

// Setting and metadata names are user-written and grouped or looked up by name, lowercased.
// Names that are also Object.prototype keys (`constructor`, `__proto__`) must be treated
// like any other custom name (`foo` here): no crash, the same diagnostics and the same output.
const PROTOTYPE_NAMES = ['constructor', '__proto__'];

const ARCH = '---\ndiagram_type: arch\n---\n';

interface Case {
  source: (key: string) => string;
  // The interpreted object that holds the key, and the property it is stored under
  holder?: (db: Database) => any;
  property?: 'metadata' | 'settings';
}

const CASES: Record<string, Case> = {
  'column setting, no value': { source: (k) => `Table t {\n  id int [${k}]\n}` },
  'column setting': { source: (k) => `Table t {\n  id int [${k}: 'x']\n}`, holder: (db) => db.tables[0].fields[0] },
  'table setting, no value': { source: (k) => `Table t [${k}] {\n  id int\n}` },
  'table setting': { source: (k) => `Table t [${k}: 'x'] {\n  id int\n}`, holder: (db) => db.tables[0] },
  'tablegroup setting': { source: (k) => `Table t { id int }\nTableGroup g [${k}: 'x'] {\n  t\n}`, holder: (db) => db.tableGroups[0] },
  'ref setting': { source: (k) => `Table a { id int }\nTable b { id int }\nRef: a.id > b.id [${k}: 'x']`, holder: (db) => db.refs[0] },
  'dep setting': { source: (k) => `Table a { id int }\nTable b { id int }\nDep p [${k}: 'x'] {\n  a -> b\n}`, holder: (db) => db.deps[0] },
  'note setting': { source: (k) => `Note n [${k}: 'x'] {\n  'hi'\n}`, holder: (db) => db.notes[0] },
  'enum element setting': { source: (k) => `Enum e {\n  a [${k}: 'x']\n}` },
  'index setting': { source: (k) => `Table t {\n  id int\n  indexes {\n    id [${k}: 'x']\n  }\n}` },
  'table partial setting': { source: (k) => `TablePartial p [${k}: 'x'] {\n  id int\n}\nTable t {\n  ~p\n}` },
  'table partial column setting': { source: (k) => `TablePartial p {\n  id int [${k}: 'x']\n}\nTable t {\n  ~p\n}`, holder: (db) => db.tablePartials[0].fields[0] },
  'Metadata Table': { source: (k) => `Table t { id int }\nMetadata Table t {\n  ${k}: 'x'\n}`, holder: (db) => db.tables[0] },
  'Metadata Column': { source: (k) => `Table t { id int }\nMetadata Column t.id {\n  ${k}: 'x'\n}`, holder: (db) => db.tables[0].fields[0] },
  'Metadata Ref': { source: (k) => `Table a { id int }\nTable b { id int }\nRef r: a.id > b.id\nMetadata Ref r {\n  ${k}: 'x'\n}`, holder: (db) => db.refs[0] },
  'Metadata Dep': { source: (k) => `Table a { id int }\nTable b { id int }\nDep p {\n  a -> b\n}\nMetadata Dep p {\n  ${k}: 'x'\n}`, holder: (db) => db.deps[0] },
  'arch node setting': { source: (k) => `${ARCH}Server api [${k}: 'x']`, holder: (db) => db.nodes![0] },
  'arch group setting': { source: (k) => `${ARCH}Server api\nGroup g [${k}: 'x'] { api }`, holder: (db) => db.groups![0] },
  'arch Metadata block': { source: (k) => `${ARCH}Server api\nMetadata api {\n  ${k}: 'x'\n}`, holder: (db) => db.nodes![0] },
  'arch link setting': { source: (k) => `${ARCH}Server a\nServer b\nLink: a > b [${k}: 'x']`, holder: (db) => db.links![0], property: 'settings' },
};

function diagnostics (source: string) {
  return interpret(source).getErrors().map((e) => ({ code: e.code, diagnostic: e.diagnostic }));
}

// A stored entry without its token, whose position depends on the key's length
function entryOf (holder: any, property: string, key: string) {
  const entry = holder[property][key];
  return typeof entry === 'object' ? { value: entry.value, type: entry.type } : entry;
}

describe('[example] setting and metadata names that are Object.prototype keys', () => {
  describe.each(PROTOTYPE_NAMES)('%s', (name) => {
    test.each(Object.entries(CASES))('%s', (_, { source, holder, property = 'metadata' }) => {
      const expected = diagnostics(source('foo'))
        .map((d) => ({ ...d, diagnostic: d.diagnostic.replace("'foo'", `'${name}'`) }));

      expect(diagnostics(source(name))).toEqual(expected);

      if (!holder) return;
      const fooHolder = holder(interpret(source('foo')).getValue() as Database);
      const nameHolder = holder(interpret(source(name)).getValue() as Database);

      // Stored as an ordinary own property, the same way as `foo`
      expect(Object.prototype.hasOwnProperty.call(nameHolder[property], name)).toBe(true);
      expect(Object.keys(nameHolder[property])).toEqual([name]);
      expect(entryOf(nameHolder, property, name)).toEqual(entryOf(fooHolder, property, 'foo'));
      expect(Object.getPrototypeOf(nameHolder[property])).toBe(Object.prototype);

      // Nothing else is written onto the element
      expect(Object.keys(nameHolder)).toEqual(Object.keys(fooHolder));
    });
  });

  test('aggregateSettingList groups a prototype-named setting as its own key', () => {
    const ast = parse('Table t [constructor, constructor, __proto__] {\n  id int\n}\n').getValue().ast;
    const table = ast.body[0] as ElementDeclarationNode;
    const settings = aggregateSettingList(table.attributeList).getValue();

    expect(Object.keys(settings).sort()).toEqual(['__proto__', 'constructor']);
    expect(getOwnedProp(settings, 'constructor')).toHaveLength(2);
    expect(getOwnedProp(settings, '__proto__')).toHaveLength(1);
  });

  test.each(PROTOTYPE_NAMES)('an arch element keyword %s is reported like any unknown keyword', (name) => {
    const expected = diagnostics(`${ARCH}Foo api`)
      .map((d) => ({ ...d, diagnostic: d.diagnostic.replaceAll('Foo', name) }));

    expect(expected).not.toEqual([]);
    expect(diagnostics(`${ARCH}${name} api`)).toEqual(expected);
  });

  test.each(PROTOTYPE_NAMES)('a custom Project field %s is stored like any custom field', (name) => {
    const source = (key: string) => `Project p {\n  ${key}: 'x'\n}`;
    const foo = interpret(source('foo')).getValue()!.project as Record<string, unknown>;
    const project = interpret(source(name)).getValue()!.project as Record<string, unknown>;

    expect(diagnostics(source(name))).toEqual(diagnostics(source('foo')));
    expect(Object.prototype.hasOwnProperty.call(project, name)).toBe(true);
    expect(project[name]).toEqual(foo.foo);
    expect(Object.getPrototypeOf(project)).toBe(Object.prototype);
  });

  test('a later Metadata block overrides inline metadata for a prototype-named key', () => {
    const db = interpret("Table t [constructor: 'a', __proto__: 'b'] {\n  id int\n}\nMetadata Table t {\n  constructor: 'c'\n  __proto__: 'd'\n}").getValue() as Database;

    const metadata = db.tables[0].metadata!;
    const valueOf = (key: string) => metadata[key].value;

    expect(Object.keys(metadata).sort()).toEqual(['__proto__', 'constructor']);
    expect(valueOf('constructor')).toBe('c');
    expect(valueOf('__proto__')).toBe('d');
    expect(Object.getPrototypeOf(metadata)).toBe(Object.prototype);
  });
});
