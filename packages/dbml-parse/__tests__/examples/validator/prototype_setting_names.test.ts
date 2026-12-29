import { describe, expect, test } from 'vitest';
import { aggregateSettingList } from '@/core/utils/validate';
import { getOwnedProp } from '@/core/utils/object';
import { ElementDeclarationNode } from '@/core/types/nodes';
import type { Database } from '@/core/types/schemaJson';
import { interpret, parse } from '@tests/utils';

// Names that are Object.prototype keys must behave like any other custom name
const PROTOTYPE_NAMES = ['constructor', '__proto__'];

const ARCH = `---
diagram_type: arch
---
`;

interface Case {
  makeInput: (key: string) => string;
  getHolder?: (db: Database) => Record<string, unknown>;
  property?: 'metadata' | 'settings';
}

const CASES: Record<string, Case> = {
  'column setting, no value': {
    makeInput: (k) => `Table t {
  id int [${k}]
}`,
  },
  'column setting': {
    makeInput: (k) => `Table t {
  id int [${k}: 'x']
}`,
    holder: (db) => db.tables[0].fields[0],
  },
  'table setting, no value': {
    makeInput: (k) => `Table t [${k}] {
  id int
}`,
  },
  'table setting': {
    makeInput: (k) => `Table t [${k}: 'x'] {
  id int
}`,
    holder: (db) => db.tables[0],
  },
  'tablegroup setting': {
    makeInput: (k) => `Table t { id int }
TableGroup g [${k}: 'x'] {
  t
}`,
    holder: (db) => db.tableGroups[0],
  },
  'ref setting': {
    makeInput: (k) => `Table a { id int }
Table b { id int }
Ref: a.id > b.id [${k}: 'x']`,
    holder: (db) => db.refs[0],
  },
  'dep setting': {
    makeInput: (k) => `Table a { id int }
Table b { id int }
Dep p [${k}: 'x'] {
  a -> b
}`,
    holder: (db) => db.deps[0],
  },
  'note setting': {
    makeInput: (k) => `Note n [${k}: 'x'] {
  'hi'
}`,
    holder: (db) => db.notes[0],
  },
  'enum element setting': {
    makeInput: (k) => `Enum e {
  a [${k}: 'x']
}`,
  },
  'index setting': {
    makeInput: (k) => `Table t {
  id int
  indexes {
    id [${k}: 'x']
  }
}`,
  },
  'table partial setting': {
    makeInput: (k) => `TablePartial p [${k}: 'x'] {
  id int
}
Table t {
  ~p
}`,
  },
  'table partial column setting': {
    makeInput: (k) => `TablePartial p {
  id int [${k}: 'x']
}
Table t {
  ~p
}`,
    holder: (db) => db.tablePartials[0].fields[0],
  },
  'Metadata Table': {
    makeInput: (k) => `Table t { id int }
Metadata Table t {
  ${k}: 'x'
}`,
    holder: (db) => db.tables[0],
  },
  'Metadata Column': {
    makeInput: (k) => `Table t { id int }
Metadata Column t.id {
  ${k}: 'x'
}`,
    holder: (db) => db.tables[0].fields[0],
  },
  'Metadata Ref': {
    makeInput: (k) => `Table a { id int }
Table b { id int }
Ref r: a.id > b.id
Metadata Ref r {
  ${k}: 'x'
}`,
    holder: (db) => db.refs[0],
  },
  'Metadata Dep': {
    makeInput: (k) => `Table a { id int }
Table b { id int }
Dep p {
  a -> b
}
Metadata Dep p {
  ${k}: 'x'
}`,
    holder: (db) => db.deps[0],
  },
  'arch node setting': {
    makeInput: (k) => `${ARCH}Server api [${k}: 'x']`,
    holder: (db) => db.nodes![0],
  },
  'arch group setting': {
    makeInput: (k) => `${ARCH}Server api
Group g [${k}: 'x'] { api }`,
    holder: (db) => db.groups![0],
  },
  'arch Metadata block': {
    makeInput: (k) => `${ARCH}Server api
Metadata api {
  ${k}: 'x'
}`,
    holder: (db) => db.nodes![0],
  },
  'arch link setting': {
    makeInput: (k) => `${ARCH}Server a
Server b
Link: a > b [${k}: 'x']`,
    holder: (db) => db.links![0],
    property: 'settings',
  },
};

function collectErrors (source: string) {
  return interpret(source).getErrors().map((e) => ({ code: e.code, diagnostic: e.diagnostic }));
}

function extractEntryWithoutToken (holder: any, property: string, key: string) {
  const entry = holder[property][key];
  return typeof entry === 'object' ? { value: entry.value, type: entry.type } : entry;
}

describe('[example] setting and metadata names that are Object.prototype keys', () => {
  describe.each(PROTOTYPE_NAMES)('%s', (name) => {
    test.each(Object.entries(CASES))('%s', (_, { makeInput, getHolder, property = 'metadata' }) => {
      const expected = collectErrors(makeInput('foo'))
        .map((d) => ({ ...d, diagnostic: d.diagnostic.replace("'foo'", `'${name}'`) }));

      expect(collectErrors(makeInput(name))).toEqual(expected);

      if (!getHolder) return;
      const fooHolder = getHolder(interpret(makeInput('foo')).getValue() as Database);
      const nameHolder = getHolder(interpret(makeInput(name)).getValue() as Database);

      expect(Object.prototype.hasOwnProperty.call(nameHolder[property], name)).toBe(true);
      expect(Object.keys(nameHolder[property])).toEqual([name]);
      expect(extractEntryWithoutToken(nameHolder, property, name)).toEqual(extractEntryWithoutToken(fooHolder, property, 'foo'));
      expect(Object.getPrototypeOf(nameHolder[property])).toBe(Object.prototype);

      expect(Object.keys(nameHolder)).toEqual(Object.keys(fooHolder));
    });
  });

  test('aggregateSettingList groups a prototype-named setting as its own key', () => {
    const ast = parse(`Table t [constructor, constructor, __proto__] {
  id int
}
`).getValue().ast;
    const table = ast.body[0] as ElementDeclarationNode;
    const settings = aggregateSettingList(table.attributeList).getValue();

    expect(Object.keys(settings).sort()).toEqual(['__proto__', 'constructor']);
    expect(getOwnedProp(settings, 'constructor')).toHaveLength(2);
    expect(getOwnedProp(settings, '__proto__')).toHaveLength(1);
  });

  test.each(PROTOTYPE_NAMES)('an arch element keyword %s is reported like any unknown keyword', (name) => {
    const expected = collectErrors(`${ARCH}Foo api`)
      .map((d) => ({ ...d, diagnostic: d.diagnostic.replaceAll('Foo', name) }));

    expect(expected).not.toEqual([]);
    expect(collectErrors(`${ARCH}${name} api`)).toEqual(expected);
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
