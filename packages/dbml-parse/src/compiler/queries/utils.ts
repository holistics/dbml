import {
  isBooleanType,
  isDateTimeType,
  isNumericType,
  tryExtractBoolean,
  tryExtractDateTime,
  tryExtractNumeric,
  tryExtractString,
} from '@/core/global_modules/records/utils/data';
import { Filepath, FilepathId } from '@/core/types/filepath';
import { UNHANDLED } from '@/core/types/module';
import Report from '@/core/types/report';
import { NodeSymbol, SchemaSymbol, SymbolKind } from '@/core/types/symbol';
import { isAlphaOrUnderscore, isDigit } from '@/core/utils/chars';
import Compiler from '..';

/**
 * Checks if an identifier is valid (can be used without quotes in DBML).
 * Valid identifiers must:
 * - Contain only alphanumeric characters and underscores
 * - Not start with a digit
 *
 * @param name - The identifier to check
 * @returns True if the identifier is valid and doesn't need quotes
 *
 * @example
 * isValidIdentifier('users') => true
 * isValidIdentifier('user_name') => true
 * isValidIdentifier('user name') => false (contains space)
 * isValidIdentifier('123users') => false (starts with digit)
 */
export function isValidIdentifier (name: string): boolean {
  if (!name) return false;
  return name.split('').every((char) => isAlphaOrUnderscore(char) || isDigit(char)) && !isDigit(name[0]);
}

/**
 * Adds double quotes around an identifier if needed.
 * Identifiers need quotes if they:
 * - Contain non-alphanumeric characters (except underscore)
 * - Start with a digit
 * - Are empty strings
 *
 * @param identifier - The identifier to potentially quote
 * @returns The identifier with double quotes if needed, otherwise unchanged
 *
 * @example
 * addDoubleQuoteIfNeeded('users') => 'users'
 * addDoubleQuoteIfNeeded('user name') => '"user name"'
 * addDoubleQuoteIfNeeded('123users') => '"123users"'
 * addDoubleQuoteIfNeeded('user-name') => '"user-name"'
 */
export function addDoubleQuoteIfNeeded (identifier: string): string {
  if (isValidIdentifier(identifier)) {
    return identifier;
  }
  return `"${escapeString(identifier)}"`;
}

// Build a quoted qualified name string from name parts
export function normalizeQualifiedName (...parts: string[]): string {
  return parts.map(addDoubleQuoteIfNeeded).join('.');
}

/**
 * Unescapes a string by processing escape sequences.
 * Handles escaped quotes (\"), common escape sequences, unicode (\uHHHH), and arbitrary escapes.
 *
 * @param str - The string to unescape
 * @returns The unescaped string
 *
 * @example
 * unescapeString('table\\"name') => 'table"name'
 * unescapeString('line1\\nline2') => 'line1\nline2'
 * unescapeString('\\u0041BC') => 'ABC'
 * unescapeString('\\x') => 'x'
 */
export function unescapeString (str: string): string {
  let result = '';
  let i = 0;

  // Handle common escape sequences
  const escapeMap: Record<string, string> = {
    'n': '\n',
    't': '\t',
    'r': '\r',
    'b': '\b',
    'f': '\f',
    'v': '\v',
    '0': '\0',
    '\\': '\\',
    '"': '"',
    '\'': '\'',
    '`': '`',
  };

  while (i < str.length) {
    if (str[i] === '\\' && i + 1 < str.length) {
      const nextChar = str[i + 1];

      // Handle unicode escape sequences \uHHHH
      if (nextChar === 'u' && i + 5 < str.length) {
        const hex = str.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          i += 6;
          continue;
        }
      }

      if (nextChar in escapeMap) {
        result += escapeMap[nextChar];
        i += 2;
      } else {
        // Unknown escape sequence - just use the character after backslash
        result += nextChar;
        i += 2;
      }
    } else {
      result += str[i];
      i++;
    }
  }

  return result;
}

/**
 * Escapes a string by adding backslashes before special characters.
 * Handles quotes and other characters that need escaping.
 *
 * @param str - The string to escape
 * @returns The escaped string
 *
 * @example
 * escapeString('table"name') => 'table\\"name'
 * escapeString('line1\nline2') => 'line1\\nline2'
 */
export interface EscapeStringOptions {
  quote?: "'" | '"' | '`' | "'''";
}

export function escapeString (str: string, options?: EscapeStringOptions): string {
  const quote = options?.quote;
  const multiline = quote === "'''";
  const quoteChar = multiline ? "'" : quote;
  let result = '';

  for (let i = 0; i < str.length; i++) {
    const char = str[i];

    switch (char) {
      case '\\':
        result += '\\\\';
        break;
      case '"':
        result += (!quoteChar || quoteChar === '"') ? '\\"' : '"';
        break;
      case '\'':
        result += (!quoteChar || quoteChar === '\'') ? "\\'" : "'";
        break;
      case '`':
        result += (!quoteChar || quoteChar === '`') ? '\\`' : '`';
        break;
      case '\n':
        result += multiline ? '\n' : '\\n';
        break;
      case '\r':
        result += multiline ? '\r' : '\\r';
        break;
      case '\t':
        result += '\\t';
        break;
      case '\b':
        result += '\\b';
        break;
      case '\f':
        result += '\\f';
        break;
      case '\v':
        result += '\\v';
        break;
      case '\0':
        result += '\\0';
        break;
      default:
        result += char;
    }
  }

  return result;
}

/**
 * Formats a typed value for DBML output.
 * Handles different data types and converts them to appropriate DBML syntax.
 *
 * @param typedValue - The record value with type information, or a primitive value
 * @returns The formatted string representation for DBML
 *
 * @example
 * formatTypedValue({ value: 1, type: 'integer' }) => '1'
 * formatTypedValue({ value: 'Alice', type: 'string' }) => "'Alice'"
 * formatTypedValue({ value: true, type: 'bool' }) => 'true'
 * formatTypedValue({ value: null, type: 'string' }) => 'null'
 * formatTypedValue({ value: '#ff0000', type: 'color' }) => '#ff0000'
 * formatTypedValue(undefined) => 'null'
 * formatTypedValue(null) => 'null'
 * formatTypedValue('Alice') => "'Alice'"
 * formatTypedValue(42) => '42'
 * formatTypedValue(true) => 'true'
 */
export type TypedValue = { value: any; type: string } | string | number | boolean | null | undefined;

export function formatTypedValue (typedValue: TypedValue): string {
  // Handle undefined and null primitives
  if (typedValue === undefined || typedValue === null) {
    return 'null';
  }

  // Handle primitive types directly
  if (typeof typedValue === 'boolean') {
    return typedValue ? 'true' : 'false';
  }

  if (typeof typedValue === 'number') {
    return String(typedValue);
  }

  if (typeof typedValue === 'string') {
    return quoteNoteValue(typedValue);
  }

  // Handle object format { value, type }
  const {
    value, type,
  } = typedValue;

  // Handle null/undefined values
  if (value === null || value === undefined || (isBooleanType(type) && typeof value === 'string' && value.toLowerCase() === 'null')) {
    return 'null';
  }

  // Handle expressions (backtick strings)
  if (type === 'expression') {
    return typeof value === 'string' && value.toLowerCase().trim() === 'null' ? 'null' : `\`${value}\``;
  }

  // Handle color literals (e.g. #fff, #aabbcc) - output as-is without quotes
  if (type === 'color') {
    return String(value);
  }

  // Try to extract typed values using tryExtract functions
  // If extraction fails, fall back to function expression

  if (isBooleanType(type)) {
    const extracted = tryExtractBoolean(value);
    if (extracted !== null) {
      return extracted ? 'true' : 'false';
    }
    // If extraction failed, wrap in function expression
    return `\`${value}\``;
  }

  if (isNumericType(type)) {
    const extracted = tryExtractNumeric(value);
    if (extracted !== null) {
      return String(extracted);
    }
    // If extraction failed, wrap in function expression
    return `\`${value}\``;
  }

  if (isDateTimeType(type)) {
    const extracted = tryExtractDateTime(value);
    if (extracted !== null) {
      return `'${escapeString(extracted)}'`;
    }
    // If extraction failed, wrap in function expression
    return `\`${value}\``;
  }

  // Default: string types and others
  const extracted = tryExtractString(value);
  if (extracted !== null) {
    return quoteNoteValue(extracted);
  }

  // If all extractions failed, wrap in function expression
  return `\`${value}\``;
}

/**
 * Splits a qualified identifier string into its components, handling quoted segments.
 *
 * Examples:
 *   - "schema.table" => ["schema", "table"]
 *   - '"schema name".table' => ["schema name", "table"]
 *   - '"schema.with.dots"."table.with.dots".column' => ["schema.with.dots", "table.with.dots", "column"]
 *   - 'schema."table name"."column name"' => ["schema", "table name", "column name"]
 *   - 'schema . table' => ["schema", "table"]
 *
 * @param identifier - The qualified identifier string to split
 * @returns Array of unquoted identifier components
 */
export function splitQualifiedIdentifier (identifier: string): string[] {
  // Match quoted strings (with escaped quotes) or unquoted identifiers
  const pattern = /"(?:[^"\\]|\\.)*"|[^."]+/g;
  const matches = identifier.match(pattern) || [];

  return matches
    .map((match) => {
      // If quoted, remove quotes and unescape
      if (match.startsWith('"') && match.endsWith('"')) {
        const content = match.slice(1, -1);
        return unescapeString(content);
      }
      // Otherwise trim whitespace from unquoted component
      return match.trim();
    })
    .filter((component) => component.length > 0);
}

export function collectTransitiveDependencies (
  compiler: Compiler,
  entrypoints: Filepath[],
): Filepath[] {
  const visited = new Set<FilepathId>();
  const result: Filepath[] = [];
  for (const entrypoint of entrypoints) {
    for (const filepath of compiler.reachableFiles(entrypoint)) {
      if (visited.has(filepath.intern())) continue;
      visited.add(filepath.intern());
      result.push(filepath);
    }
  }
  return result;
}

// Canonical enumeration of visible symbols, rooted at each file's programSymbol
//
// WARNING: always go through `compiler.symbolMembers`, never use usableMembers in this function
export function allVisibleMembers (compiler: Compiler): Report<NodeSymbol[]> {
  const members: NodeSymbol[] = [];
  const errors: any[] = [];
  const warnings: any[] = [];

  compiler.bindProject();
  for (const astReport of compiler.parseProject().values()) {
    errors.push(...astReport.getErrors());
    warnings.push(...astReport.getWarnings());
    const programSymbol = compiler.nodeSymbol(astReport.getValue().ast).getFiltered(UNHANDLED);
    if (!programSymbol) continue;

    const top = compiler.symbolMembers(programSymbol);
    errors.push(...top.getErrors());
    warnings.push(...top.getWarnings());
    for (const member of top.getFiltered(UNHANDLED) ?? []) {
      members.push(member);
      if (member instanceof SchemaSymbol && member.isKind(SymbolKind.Schema)) {
        const sub = compiler.symbolMembers(member);
        errors.push(...sub.getErrors());
        warnings.push(...sub.getWarnings());
        members.push(...(sub.getFiltered(UNHANDLED) ?? []));
      }
    }
  }

  return new Report(members, errors, warnings);
}

/**
 * Wraps a note value in the appropriate DBML quote style.
 * Uses triple quotes for multiline content, single quotes otherwise.
 */
export function quoteNoteValue (value: string): string {
  if (value.includes('\n')) {
    return `'''\n${value}\n'''`;
  }
  return `'${escapeString(value)}'`;
}
