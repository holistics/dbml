import { describe, expect, test } from 'vitest';
import { aggregateSettingList } from '@/core/utils/validate';
import { getOwnedProp } from '@/core/utils/object';
import { ElementDeclarationNode } from '@/core/types/nodes';
import type { Database } from '@/core/types/schemaJson';
import { interpret, parse } from '@tests/utils';

// Names that are Object.prototype keys must behave like any other custom name
const PROTOTYPE_NAMES = ['constructor', '__proto__'];

const ARCH_HEADER = [
  '---',
  'diagram_type: arch',
  '---',
].join('\n');

// Each case: a function that builds DBML with the key inserted, and optionally
// how to find the element that holds the key in the interpreted output
const CASES: [string, (k: string) => string, ((db: Database) => Record<string, unknown>)?, ('metadata' | 'settings')?][] = [
  ['column setting, no value',        (k) => lines('Table t {', `  id int [${k}]`, '}')],
  ['column setting',                  (k) => lines('Table t {', `  id int [${k}: 'x']`, '}'), (db) => db.tables[0].fields[0]],
  ['table setting, no value',         (k) => lines(`Table t [${k}] {`, '  id int', '}')],
  ['table setting',                   (k) => lines(`Table t [${k}: 'x'] {`, '  id int', '}'), (db) => db.tables[0]],
  ['tablegroup setting',              (k) => lines('Table t { id int }', `TableGroup g [${k}: 'x'] {`, '  t', '}'), (db) => db.tableGroups[0]],
  ['ref setting',                     (k) => lines('Table a { id int }', 'Table b { id int }', `Ref: a.id > b.id [${k}: 'x']`), (db) => db.refs[0]],
  ['dep setting',                     (k) => lines('Table a { id int }', 'Table b { id int }', `Dep p [${k}: 'x'] {`, '  a -> b', '}'), (db) => db.deps[0]],
  ['note setting',                    (k) => lines(`Note n [${k}: 'x'] {`, "  'hi'", '}'), (db) => db.notes[0]],
  ['enum element setting',            (k) => lines('Enum e {', `  a [${k}: 'x']`, '}')],
  ['index setting',                   (k) => lines('Table t {', '  id int', '  indexes {', `    id [${k}: 'x']`, '  }', '}')],
  ['table partial setting',           (k) => lines(`TablePartial p [${k}: 'x'] {`, '  id int', '}', 'Table t {', '  ~p', '}')],
  ['table partial column setting',    (k) => lines('TablePartial p {', `  id int [${k}: 'x']`, '}', 'Table t {', '  ~p', '}'), (db) => db.tablePartials[0].fields[0]],
  ['Metadata Table',                  (k) => lines('Table t { id int }', 'Metadata Table t {', `  ${k}: 'x'`, '}'), (db) => db.tables[0]],
  ['Metadata Column',                 (k) => lines('Table t { id int }', 'Metadata Column t.id {', `  ${k}: 'x'`, '}'), (db) => db.tables[0].fields[0]],
  ['Metadata Ref',                    (k) => lines('Table a { id int }', 'Table b { id int }', 'Ref r: a.id > b.id', 'Metadata Ref r {', `  ${k}: 'x'`, '}'), (db) => db.refs[0]],
  ['Metadata Dep',                    (k) => lines('Table a { id int }', 'Table b { id int }', 'Dep p {', '  a -> b', '}', 'Metadata Dep p {', `  ${k}: 'x'`, '}'), (db) => db.deps[0]],
  ['arch node setting',               (k) => lines(ARCH_HEADER, `Server api [${k}: 'x']`), (db) => db.nodes![0]],
  ['arch group setting',              (k) => lines(ARCH_HEADER, 'Server api', `Group g [${k}: 'x'] { api }`), (db) => db.groups![0]],
  ['arch Metadata block',             (k) => lines(ARCH_HEADER, 'Server api', 'Metadata api {', `  ${k}: 'x'`, '}'), (db) => db.nodes![0]],
  ['arch link setting',               (k) => lines(ARCH_HEADER, 'Server a', 'Server b', `Link: a > b [${k}: 'x']`), (db) => db.links![0], 'settings'],
];

function lines (...parts: string[]): string {
  return parts.join('\n');
}

function collectErrors (source: string) {
  return interpret(source).getErrors().map((e) => ({ code: e.code, diagnostic: e.diagnostic }));
}

function extractEntryWithoutToken (holder: Record<string, unknown>, property: string, key: string) {
  const entry = (holder[property] as Record<string, unknown>)[key];
  return typeof entry === 'object' ? { value: (entry as Record<string, unknown>).value, type: (entry as Record<string, unknown>).type } : entry;
}

describe('[example] setting and metadata names that are Object.prototype keys', () => {
  describe.each(PROTOTYPE_NAMES)('%s', (name) => {
    test.each(CASES)('%s', (_, makeInput, getHolder, property = 'metadata') => {
      const expected = collectErrors(makeInput('foo'))
        .map((d) => ({ ...d, diagnostic: d.diagnostic.replace("'foo'", `'${name}'`) }));

      expect(collectErrors(makeInput(name))).toEqual(expected);

      if (!getHolder) return;
      const fooHolder = getHolder(interpret(makeInput('foo')).getValue() as Database);
      const nameHolder = getHolder(interpret(makeInput(name)).getValue() as Database);

      expect(Object.prototype.hasOwnProperty.call(nameHolder[property], name)).toBe(true);
      expect(Object.keys(nameHolder[property] as object)).toEqual([name]);
      expect(extractEntryWithoutToken(nameHolder, property, name)).toEqual(extractEntryWithoutToken(fooHolder, property, 'foo'));
      expect(Object.getPrototypeOf(nameHolder[property])).toBe(Object.prototype);

      expect(Object.keys(nameHolder)).toEqual(Object.keys(fooHolder));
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

  test.each(PROTOTYPE_NAMES)('an arch element keyword %s is reported like any unknown keyword', (name) => {
    const expected = collectErrors(lines(ARCH_HEADER, 'Foo api'))
      .map((d) => ({ ...d, diagnostic: d.diagnostic.replaceAll('Foo', name) }));

    expect(expected).not.toEqual([]);
    expect(collectErrors(lines(ARCH_HEADER, `${name} api`))).toEqual(expected);
  });

  test.each(PROTOTYPE_NAMES)('a custom Project field %s is stored like any custom field', (name) => {
    const makeProjectField = (key: string) => `Project p {
  ${key}: 'x'
}`;
    const foo = interpret(makeProjectField('foo')).getValue()!.project as Record<string, unknown>;
    const project = interpret(makeProjectField(name)).getValue()!.project as Record<string, unknown>;

    expect(collectErrors(makeProjectField(name))).toEqual(collectErrors(makeProjectField('foo')));
    expect(Object.prototype.hasOwnProperty.call(project, name)).toBe(true);
    expect(project[name]).toEqual(foo.foo);
    expect(Object.getPrototypeOf(project)).toBe(Object.prototype);
  });

  test('a later Metadata block overrides inline metadata for a prototype-named key', () => {
    const input = `Table t [constructor: 'a', __proto__: 'b'] {
  id int
}
Metadata Table t {
  constructor: 'c'
  __proto__: 'd'
}`;
    const db = interpret(input).getValue() as Database;

    const metadata = db.tables[0].metadata!;
    const valueOf = (key: string) => metadata[key].value;

    expect(Object.keys(metadata).sort()).toEqual(['__proto__', 'constructor']);
    expect(valueOf('constructor')).toBe('c');
    expect(valueOf('__proto__')).toBe('d');
    expect(Object.getPrototypeOf(metadata)).toBe(Object.prototype);
  });
});
