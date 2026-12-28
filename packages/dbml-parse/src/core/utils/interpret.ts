import type Compiler from '@/compiler';
import {
  CompileError, CompileErrorCode, CompileWarning, type QuickFix,
} from '@/core/types/errors';
import type {
  Color, ColumnType, CustomMetadata, CustomMetadataValue, TokenPosition,
} from '@/core/types/schemaJson';
import {
  ArrayNode, CallExpressionNode, FunctionApplicationNode, FunctionExpressionNode, IdentifierStreamNode, PrimaryExpressionNode,
} from '@/core/types/nodes';
import type { SyntaxNode } from '@/core/types/nodes';
import Report from '@/core/types/report';
import { UNHANDLED } from '@/core/types/module';
import {
  destructureComplexVariable, destructureMemberAccessExpression, extractBooleanLiteral, extractQuotedStringToken, extractSignedNumber, extractVariableFromExpression,
} from './expression';
import {
  isExpressionASignedNumberExpression, isDotDelimitedIdentifier, isExpressionAQuotedString, isExpressionAnIdentifierNode, isValidHexColor,
  Settings,
} from './validate';
import { extractNumber, getNumberTextFromExpression } from './numbers';
import { NONE_COLOR } from '@/constants';
import { SettingName } from '../types';
import type { MetadataField, MetadataFieldRegistry, MetadataTarget } from '@/core/global_modules/metadata/utils';

export function getTokenPosition (node: SyntaxNode): TokenPosition {
  return {
    start: {
      offset: node.startPos.offset,
      line: node.startPos.line + 1,
      column: node.startPos.column + 1,
    },
    end: {
      offset: node.endPos.offset,
      line: node.endPos.line + 1,
      column: node.endPos.column + 1,
    },
    filepath: node.filepath,
  };
}

export function normalizeNote (content: string): string {
  const lines = content.split('\n');
  const trimmedTopEmptyLines = lines.slice(lines.findIndex((line) => line.trimStart() !== ''));
  const nonEmptyLines = trimmedTopEmptyLines.filter((line) => line.trimStart());
  if (nonEmptyLines.length === 0) return trimmedTopEmptyLines.join('\n');
  const minIndent = Math.min(...nonEmptyLines.map((line) => line.length - line.trimStart().length));
  return trimmedTopEmptyLines.map((line) => line.slice(minIndent)).join('\n');
}

export function extractElementName (nameNode: SyntaxNode): {
  schemaName: string[];
  name: string;
} {
  const fragments = destructureComplexVariable(nameNode);
  if (!fragments || fragments.length === 0) {
    return {
      schemaName: [],
      name: '',
    };
  }
  const name = fragments[fragments.length - 1];
  return {
    name,
    schemaName: fragments.slice(0, -1),
  };
}

// A quoted string normalized as note content
export function extractNote (node?: SyntaxNode): string | undefined {
  const content = extractQuotedStringToken(node);
  return content === undefined ? undefined : normalizeNote(content);
}

export function extractHexColor (node?: SyntaxNode): Color | undefined {
  return isValidHexColor(node) ? node.expression.literal.value as Color : undefined;
}

export function extractColor (node?: SyntaxNode): Color | undefined {
  if (isValidHexColor(node)) return node.expression.literal.value as Color;

  // Support `color: none` as transparent
  if (isExpressionAnIdentifierNode(node)) {
    const value = extractVariableFromExpression(node);
    if (value?.toLowerCase() === NONE_COLOR) return NONE_COLOR;
  }
  return undefined;
}

export function processDefaultValue (valueNode?: SyntaxNode): {
  type: 'number' | 'string' | 'boolean' | 'expression';
  value: string | number;
} | undefined {
  if (!valueNode) return undefined;
  if (isExpressionAQuotedString(valueNode)) {
    const str = extractQuotedStringToken(valueNode);
    if (str !== undefined) return {
      value: str,
      type: 'string',
    };
  }
  if (isExpressionASignedNumberExpression(valueNode)) return {
    type: 'number',
    value: extractNumber(valueNode),
  };
  if (isExpressionAnIdentifierNode(valueNode)) return {
    value: valueNode.expression.variable.value.toLowerCase(),
    type: 'boolean',
  };
  if (valueNode instanceof FunctionExpressionNode && valueNode.value) return {
    value: valueNode.value.value,
    type: 'expression',
  };
  if (isDotDelimitedIdentifier(valueNode)) {
    const fragments = destructureMemberAccessExpression(valueNode);
    const last = fragments?.at(-1);
    const val = last ? extractVariableFromExpression(last) : undefined;
    if (val !== undefined) return {
      value: val,
      type: 'string',
    };
  }
  return undefined;
}

export function processColumnType (
  compiler: Compiler,
  typeNode: SyntaxNode,
): Report<ColumnType> {
  let typeSuffix = '';
  let typeArgs: string | null = null;

  if (typeNode instanceof CallExpressionNode) {
    const argElements = typeNode.argumentList?.elementList ?? [];
    typeArgs = argElements.map((e) => {
      if (isExpressionASignedNumberExpression(e)) return getNumberTextFromExpression(e);
      if (isExpressionAQuotedString(e)) return extractQuotedStringToken(e);
      return extractVariableFromExpression(e);
    }).join(',');
    typeSuffix = `(${typeArgs})`;

    if (!typeNode.callee) return new Report({
      schemaName: null,
      type_name: '',
      args: typeArgs,
    });
    typeNode = typeNode.callee;
  }

  while (typeNode instanceof CallExpressionNode || typeNode instanceof ArrayNode) {
    if (typeNode instanceof CallExpressionNode) {
      const args = (typeNode.argumentList?.elementList ?? []).map((e) => {
        if (isExpressionASignedNumberExpression(e)) return getNumberTextFromExpression(e);
        if (isExpressionAQuotedString(e)) return extractQuotedStringToken(e);
        return extractVariableFromExpression(e);
      }).join(',');
      typeSuffix = `(${args})${typeSuffix}`;
      if (!typeNode.callee) break;
      typeNode = typeNode.callee;
    } else if (typeNode instanceof ArrayNode) {
      const indexer = `[${(typeNode.indexer?.elementList ?? []).map((e: any) => e?.name?.expression?.literal?.value ?? '').join(',')}]`;
      typeSuffix = `${indexer}${typeSuffix}`;
      if (!typeNode.array) break;
      typeNode = typeNode.array;
    }
  }

  // If the type resolves to an imported/aliased symbol, use its canonical name
  const refereeNode = destructureMemberAccessExpression(typeNode)?.at(-1) ?? typeNode;
  const referee = compiler.nodeReferee(refereeNode).getFiltered(UNHANDLED);
  if (referee && referee !== referee.originalSymbol) {
    const { name, schema } = referee.originalSymbol.interpretedName(compiler, typeNode.filepath);
    return new Report({
      schemaName: schema || null,
      type_name: `${name}${typeSuffix}`,
      args: typeArgs,
    });
  }

  const {
    name: typeName, schemaName: typeSchemaName,
  } = extractElementName(typeNode);
  if (typeSchemaName.length > 1) {
    return new Report(
      {
        schemaName: typeSchemaName[0] ?? null,
        type_name: `${typeName}${typeSuffix}`,
        args: typeArgs,
      },
      [
        new CompileError(CompileErrorCode.UNSUPPORTED, 'Nested schema is not supported', typeNode),
      ],
    );
  }

  return new Report({
    schemaName: typeSchemaName.length === 0 ? null : typeSchemaName[0],
    type_name: `${typeName}${typeSuffix}`,
    args: typeArgs,
  });
}

/**
  * Extract inline custom metadata from an aggregated setting list, excluding the given recognized settings.
  * Used for columns, whose recognized settings (pk, ref, note, .etc) are interpreted by the column symbol rather than field specs.
  *
  * NOTE: This is used during interpret phase, so no need to validate values, just extract them
  */
export function extractCustomInlineMetadata (settingMap: Settings, builtinSettings: readonly SettingName[]): CustomMetadata {
  const builtins = new Set(builtinSettings.map((n) => n.toLowerCase()));
  const values: [string, CustomMetadataValue][] = [];

  for (const [name, attrs] of Object.entries(settingMap)) {
    if (builtins.has(name.toLowerCase())) continue;
    const attr = attrs[0];
    const value = extractMetadataValue(attr.value);
    if (value !== undefined) values.push([name, { ...value, token: getTokenPosition(attr) }]);
  }

  return Object.fromEntries(values);
}

// The builtin field a metadata key stands for, if any.
// Keys come from the source, so inherited ones such as `constructor` must not match
export function getMetadataField<T extends MetadataTarget> (
  registry: MetadataFieldRegistry<T, any>,
  name: string,
): MetadataField<T, any> | undefined {
  return Object.hasOwn(registry, name) ? registry[name] : undefined;
}

/**
  * Interpret an element's aggregated setting list as metadata:
  * - Builtin fields (headercolor and note in `table`, color in `tablegroup`, .etc) are parsed and assigned onto the element by their field spec
  * - Every other key becomes free-form custom metadata on `element.metadata`
  *
  * Invalid values are skipped (reported at validate phase).
  */
export function assignInlineMetadata<T extends MetadataTarget> (
  element: Partial<T>,
  settingMap: Settings,
  registry: MetadataFieldRegistry<T, any>,
): void {
  const metadata: [string, CustomMetadataValue][] = [];

  for (const [name, attrs] of Object.entries(settingMap)) {
    const attr = attrs[0];
    const field = getMetadataField(registry, name);
    if (field) {
      const value = field.parse(attr.value);
      if (value !== undefined) field.assign(element, value, getTokenPosition(attr));
      continue;
    }

    const value = extractMetadataValue(attr.value);
    if (value !== undefined) metadata.push([name, { ...value, token: getTokenPosition(attr) }]);
  }

  element.metadata = Object.fromEntries(metadata);
}

// Best-effort scalar extraction for a free-form metadata value node.
// Tries: boolean -> signed number -> quoted string -> color.
// A body field's callee followed by more words (`owner: true b`) is not a scalar: the value is the whole line, not its first word
export function extractMetadataValue (node?: SyntaxNode): Omit<CustomMetadataValue, 'token'> | undefined {
  if (!node) return undefined;
  const parent = node.parentNode;
  if (parent instanceof FunctionApplicationNode && parent.callee === node && parent.args.length > 0) return undefined;

  const boolean = extractBooleanLiteral(node);
  if (boolean !== null) return { value: boolean, type: 'bool' };

  const number = extractSignedNumber(node);
  if (number !== null) return { value: number, type: 'number' };

  const quoted = extractQuotedStringToken(node);
  if (quoted !== undefined) return { value: quoted, type: 'string' };

  const color = extractColor(node);
  if (color !== undefined) return { value: color, type: 'color' };

  return undefined;
}

/**
  * The unquoted words of a bare text value, and the source range they span:
  * - `data` (a single identifier)
  * - `data team` in a setting list (an identifier stream)
  * - `data team` in a body field (a callee applied to identifier args). Given the callee alone, it is lifted to the whole application.
  * - with `source` (the file's text), a body field may also mix in literals (`'x' b`, `"x" b`, `1 b`). Each word is then taken as written in the source
  * Without `source`, every word must be a plain identifier (`"team"` is not one).
  * Undefined for anything else, e.g. `a.b` or `data [x]`.
  */
export function bareTextValue (node?: SyntaxNode, source?: string): { text: string; start: number; end: number } | undefined {
  if (!node) return undefined;
  const parent = node.parentNode;
  const value = parent instanceof FunctionApplicationNode && parent.callee === node ? parent : node;

  const identifier = (part?: SyntaxNode) => (isExpressionAnIdentifierNode(part) ? extractVariableFromExpression(part) : undefined);
  const word = (part?: SyntaxNode) => (source !== undefined && part instanceof PrimaryExpressionNode
    ? source.slice(part.start, part.end)
    : identifier(part));
  const words = value instanceof IdentifierStreamNode
    ? value.identifiers.map((token) => token.value)
    : value instanceof FunctionApplicationNode
      ? [value.callee, ...value.args].map(word)
      : [identifier(value)];
  if (!words.length || words.some((word) => word === undefined)) return undefined;

  return { text: words.join(' '), start: value.start, end: value.end };
}

/**
  * Like extractMetadataValue, but also accepts a bare text value (`owner: data team`) as a string.
  * Only for positions that still accept unquoted text for backward compatibility (Dep settings and body fields).
  */
export function extractLegacyMetadataValue (node?: SyntaxNode, source?: string): ReturnType<typeof extractMetadataValue> {
  const value = extractMetadataValue(node);
  if (value !== undefined) return value;
  const bare = bareTextValue(node, source);
  return bare ? { value: bare.text, type: 'string' } : undefined;
}

function quoteBareText (bare: { text: string; start: number; end: number }, errorNode: SyntaxNode): { quoted: string; quickFix: QuickFix } {
  // Prefer double quotes for text with a single quote (`'x' b` -> `"'x' b"`), else single quotes with escapes
  const escaped = bare.text.replace(/\\/g, '\\\\');
  const quoted = bare.text.includes('\'') && !bare.text.includes('"')
    ? `"${escaped}"`
    : `'${escaped.replace(/'/g, '\\\'')}'`;
  return {
    quoted,
    quickFix: {
      title: `Quote the value: ${quoted}`,
      shortTitle: 'Quote value',
      filepath: errorNode.filepath,
      edits: [{ start: bare.start, end: bare.end, newText: quoted }],
      isPreferred: true,
    },
  };
}

/**
  * Error for a custom metadata value that is not a property value type (string, color, number, boolean).
  * A bare text value (`owner: data team`) gets a quoting hint and a quick fix that quotes it.
  * `valueNode` is the value (or a body field's callee), `errorNode` is where the error is reported.
  */
export function invalidMetadataValueError (
  code: CompileErrorCode,
  subject: string,
  valueNode: SyntaxNode | undefined,
  errorNode: SyntaxNode,
): CompileError {
  const message = `${subject} must be a string, a color literal, a number literal, or a boolean literal`;
  const bare = bareTextValue(valueNode);
  if (!bare) return new CompileError(code, message, errorNode);

  const { quoted, quickFix } = quoteBareText(bare, errorNode);
  return new CompileError(code, `${message}. Did you mean ${quoted}? Text values must be quoted`, errorNode, {
    quickFixes: [quickFix],
  });
}

/**
  * Diagnostic for a custom metadata value in a position that still accepts unquoted text for backward compatibility (Dep settings and body fields).
  * - a property value type: nothing
  * - a bare text value: a deprecation warning with a quick fix that quotes it
  * - anything else: the same error as invalidMetadataValueError
  * `source` (the file's text) lets a body field's bare text mix in literals (`'x' b`), see bareTextValue
  */
export function legacyMetadataValueDiagnostic (
  codes: { invalid: CompileErrorCode; deprecated: CompileErrorCode },
  subject: string,
  valueNode: SyntaxNode | undefined,
  errorNode: SyntaxNode,
  source?: string,
): { errors: CompileError[]; warnings: CompileWarning[] } {
  if (extractMetadataValue(valueNode) !== undefined) return { errors: [], warnings: [] };
  const bare = bareTextValue(valueNode, source);
  if (!bare) return { errors: [invalidMetadataValueError(codes.invalid, subject, valueNode, errorNode)], warnings: [] };

  const { quoted, quickFix } = quoteBareText(bare, errorNode);
  return {
    errors: [],
    warnings: [
      new CompileWarning(
        codes.deprecated,
        `${subject} has an unquoted text value, which is deprecated. Did you mean ${quoted}? Text values should be quoted`,
        errorNode,
        { quickFixes: [quickFix] },
      ),
    ],
  };
}
