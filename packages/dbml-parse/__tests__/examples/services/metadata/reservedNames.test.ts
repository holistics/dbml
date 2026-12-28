import { describe, expect, it } from 'vitest';
import { CompileErrorCode } from '@/index';
import { interpret, excludeMetadataValueToken } from '../../../utils';

// Lowercase names that plain objects inherit from Object.prototype
describe.each(['constructor', '__proto__'])("[example] setting named '%s'", (name) => {
  // An own `__proto__` key, unlike in an object literal
  const metadata = Object.fromEntries([[name, { value: 'x', type: 'string' }]]);

  it.each([
    ['column', `Table t { id int [${name}] }`, CompileErrorCode.INVALID_COLUMN_SETTING_VALUE],
    ['table', `Table t [${name}] { id int }`, CompileErrorCode.INVALID_TABLE_SETTING_VALUE],
    ['table group', `TableGroup g [${name}] {}`, CompileErrorCode.INVALID_TABLEGROUP_SETTING_VALUE],
    ['enum value', `Enum e { a [${name}] }`, CompileErrorCode.UNKNOWN_ENUM_ELEMENT_SETTING],
    ['index', `Table t { id int\n indexes { id [${name}] } }`, CompileErrorCode.UNKNOWN_INDEX_SETTING],
    ['check', `Table t { id int\n checks { \`id > 0\` [${name}] } }`, CompileErrorCode.UNKNOWN_CHECK_SETTING],
  ])('is reported like any other invalid %s setting', (_, source, code) => {
    expect(interpret(source).getErrors().map((e) => e.code)).toEqual([code]);
  });

  it('is reported when it appears twice', () => {
    const errors = interpret(`Table t { id int [${name}: 'x', ${name}: 'y'] }`).getErrors();
    expect(errors.map((e) => e.code)).toEqual([CompileErrorCode.DUPLICATE_COLUMN_SETTING, CompileErrorCode.DUPLICATE_COLUMN_SETTING]);
  });

  it('is kept as inline custom metadata', () => {
    const result = interpret(`Table t [${name}: 'x'] { id int [${name}: 'x'] }`);
    expect(result.getErrors()).toHaveLength(0);
    const table = result.getValue()!.tables[0];
    expect(Object.entries(excludeMetadataValueToken(table.metadata))).toEqual(Object.entries(metadata));
    expect(Object.entries(excludeMetadataValueToken(table.fields[0].metadata))).toEqual(Object.entries(metadata));
  });

  it('is kept as custom metadata of a Metadata block', () => {
    const result = interpret(`Table t { id int }\nMetadata Table t { ${name}: 'x' }`);
    expect(result.getErrors()).toHaveLength(0);
    expect(Object.entries(excludeMetadataValueToken(result.getValue()!.tables[0].metadata))).toEqual(Object.entries(metadata));
  });

  it('is kept as custom metadata of a Dep', () => {
    const result = interpret(`Table a { id int }\nTable b { id int }\nDep: a.id -> b.id [${name}: 'x']`);
    expect(result.getErrors()).toHaveLength(0);
    expect(Object.entries(excludeMetadataValueToken(result.getValue()!.deps[0].metadata))).toEqual(Object.entries(metadata));
  });
});
