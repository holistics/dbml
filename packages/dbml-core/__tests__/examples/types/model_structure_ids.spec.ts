import path from 'path';
import ts from 'typescript';
import { test, expect, describe } from 'vitest';

// Type-checks a small consumer file against the published declarations in `types/`,
// so that runtime properties missing from the hand-written .d.ts files are caught.
// Requires `yarn build` (types/model_structure/element.d.ts re-exports from lib/).
const typesDir = path.resolve(__dirname, '../../../types');
const consumerFile = path.join(typesDir, '__consumer__.ts');

function typeCheck (source: string): string[] {
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile } = host;
  host.fileExists = (fileName) => fileName === consumerFile || fileExists.call(host, fileName);
  host.readFile = (fileName) => (fileName === consumerFile ? source : readFile.call(host, fileName));
  host.getSourceFile = (fileName, languageVersion, ...rest) => (
    fileName === consumerFile
      ? ts.createSourceFile(fileName, source, languageVersion)
      : getSourceFile.call(host, fileName, languageVersion, ...rest)
  );

  const program = ts.createProgram([consumerFile], options, host);
  return ts.getPreEmitDiagnostics(program, program.getSourceFile(consumerFile))
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('@dbml/core - type declarations', () => {
  test('reports unknown properties', () => {
    const source = `
      import type Schema from './model_structure/schema';
      declare const schema: Schema;
      export const missing = schema.notAProperty;
    `;

    expect(typeCheck(source)).toEqual([
      "Property 'notAProperty' does not exist on type 'Schema'.",
    ]);
  });

  test('model structure elements declare their numeric id', () => {
    const source = `
      import type Schema from './model_structure/schema';
      import type Table from './model_structure/table';
      import type Field from './model_structure/field';
      import type Check from './model_structure/check';
      import type Index from './model_structure/indexes';
      import type IndexColumn from './model_structure/indexColumn';
      import type Enum from './model_structure/enum';
      import type EnumValue from './model_structure/enumValue';
      import type Ref from './model_structure/ref';
      import type Endpoint from './model_structure/endpoint';

      declare const schema: Schema;
      declare const table: Table;
      declare const field: Field;
      declare const check: Check;
      declare const index: Index;
      declare const indexColumn: IndexColumn;
      declare const _enum: Enum;
      declare const enumValue: EnumValue;
      declare const ref: Ref;
      declare const endpoint: Endpoint;

      export const ids: number[] = [
        schema.id,
        table.id,
        field.id,
        check.id,
        index.id,
        indexColumn.id,
        _enum.id,
        enumValue.id,
        ref.id,
        endpoint.id,
      ];
    `;

    expect(typeCheck(source)).toEqual([]);
  });
});
