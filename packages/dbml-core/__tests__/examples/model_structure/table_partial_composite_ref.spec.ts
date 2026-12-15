import Parser from '../../../src/parse/Parser';
import { test, describe, expect } from 'vitest';

const dbml = `
Table relationship {
  customer_id bigint
  employee_id bigint

  indexes {
    (customer_id, employee_id) [pk]
  }
}

TablePartial rel {
  customer_id bigint [not null]
  employee_id bigint [not null]
}

Ref fk_rel: rel.(customer_id, employee_id) > relationship.(customer_id, employee_id) [delete: cascade]

TablePartial self_rel {
  id int [not null]
  ref_a int [not null]
  parent_a int [not null]
  parent_b int [not null]
}

Ref: self_rel.(parent_a, parent_b) <> self_rel.(id, ref_a)

Table preferred_relationship {
  ~rel
  category text
}

Table archived_relationship {
  id int [pk]
  ~rel
  ~self_rel
}

// Every column of rel is overridden by the table, so the Ref is not applied
Table overriding_relationship {
  customer_id int
  employee_id int
  ~rel
}
`;

describe('@dbml/core - TablePartial composite Ref', () => {
  const database = (new Parser()).parse(dbml, 'dbmlv2');
  const { refs } = database.schemas[0];

  const endpointsOf = (ref: any) => ref.endpoints.map((e: any) => ({
    tableName: e.tableName,
    fieldNames: e.fieldNames,
    relation: e.relation,
  }));
  const refsFrom = (tableName: string) => refs.filter((r: any) => r.endpoints[0].tableName === tableName);

  test('the TablePartial Ref is not a Ref of its own', () => {
    expect(refs.some((r: any) => r.endpoints.some((e: any) => e.tableName === 'rel' || e.tableName === 'self_rel'))).toBe(false);
  });

  test('every table injecting the TablePartial gets the composite Ref', () => {
    ['preferred_relationship', 'archived_relationship'].forEach((tableName) => {
      const tableRefs = refsFrom(tableName).filter((r: any) => r.endpoints[1].tableName === 'relationship');
      expect(tableRefs.length).toBe(1);
      const [ref] = tableRefs;
      expect(endpointsOf(ref)).toEqual([
        { tableName, fieldNames: ['customer_id', 'employee_id'], relation: '*' },
        { tableName: 'relationship', fieldNames: ['customer_id', 'employee_id'], relation: '1' },
      ]);
      expect(ref.name).toBe('fk_rel');
      expect(ref.onDelete).toBe('cascade');
      expect(ref.injectedPartial?.name).toBe('rel');
      expect(ref.endpoints[0].fields.map((f: any) => f.table.name)).toEqual([tableName, tableName]);
    });
  });

  test('a self-referencing TablePartial Ref references the injecting table', () => {
    const tableRefs = refsFrom('archived_relationship').filter((r: any) => r.endpoints[1].tableName === 'archived_relationship');
    expect(tableRefs.length).toBe(1);
    expect(endpointsOf(tableRefs[0])).toEqual([
      { tableName: 'archived_relationship', fieldNames: ['parent_a', 'parent_b'], relation: '*' },
      { tableName: 'archived_relationship', fieldNames: ['id', 'ref_a'], relation: '*' },
    ]);
    expect(tableRefs[0].injectedPartial?.name).toBe('self_rel');
  });

  test('the Ref is not applied when no column of the TablePartial is injected', () => {
    expect(refsFrom('overriding_relationship')).toEqual([]);
  });
});
