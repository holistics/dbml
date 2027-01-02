import { isComment } from '@/core/lexer/utils';
import { getMemberChain } from '@/core/parser/utils';
import type { Filepath } from '@/core/types/filepath';
import { BlockExpressionNode, ProgramNode, SyntaxNode } from '@/core/types/nodes';
import Report from '@/core/types/report';
import { type SyntaxToken, SyntaxTokenKind } from '@/core/types/tokens';
import type Compiler from '../../index';
import type { TextEdit } from './applyTextEdits';

const INDENT = '  ';

const OPENING = [
  SyntaxTokenKind.LBRACE,
  SyntaxTokenKind.LBRACKET,
  SyntaxTokenKind.LPAREN,
];

const CLOSING = [
  SyntaxTokenKind.RBRACE,
  SyntaxTokenKind.RBRACKET,
  SyntaxTokenKind.RPAREN,
];

/**
 * Formats the whitespace of a file: indentation, spacing, trailing spaces and blank lines.
 * Tokens and comments are kept as written, and a line break is never added or removed between two tokens.
 * A file with syntax errors gets no edits, only the errors.
 */
export function formatEdit (this: Compiler, filepath: Filepath): Report<TextEdit[]> {
  const parsed = this.parseFile(filepath);
  if (parsed.getErrors().length > 0) return new Report<TextEdit[]>([], parsed.getErrors());

  const source = this.getSource(filepath) ?? '';
  const { ast, tokens } = parsed.getValue();
  const statements = statementStarts(ast);
  const eol = /\r?\n/.exec(source)?.[0] ?? '\n';

  const edits: TextEdit[] = [];
  const brackets: { kind: SyntaxTokenKind; indent: number }[] = [];
  let lineIndent = 0;
  let previous: SyntaxToken | undefined;
  let start = 0;

  const visit = (token: SyntaxToken, opensSettingList: boolean) => {
    const gap = source.slice(start, token.start);
    const lineBreaks = gap.split('\n').length - 1;
    const closes = CLOSING.includes(token.kind);
    const enclosing = brackets.at(-1);
    let newText: string;

    if (token.kind === SyntaxTokenKind.EOF) {
      newText = previous ? eol : '';
    } else if (!previous || lineBreaks > 0) {
      lineIndent = enclosing ? enclosing.indent + 1 : 0;
      if (closes) lineIndent -= 1;
      else if (isContinuation(token, enclosing?.kind, statements)) lineIndent += 1;

      const keepBlankLine = lineBreaks > 1 && !closes && !(previous && OPENING.includes(previous.kind));
      newText = (previous ? eol.repeat(keepBlankLine ? 2 : 1) : '') + INDENT.repeat(lineIndent);
      if (opensSettingList) newText = ` ${newText}`;
    } else {
      newText = spaceBetween(previous, token, gap);
    }

    if (newText !== gap) edits.push({ start, end: token.start, newText });

    if (OPENING.includes(token.kind)) brackets.push({ kind: token.kind, indent: lineIndent });
    else if (closes) brackets.pop();

    previous = token;
    start = contentEnd(token, source);
  };

  for (const token of tokens) {
    // `users \n[...]` has settings and `users\n[...]` is an array, so that trailing space has to stay
    const opensSettingList = token.kind === SyntaxTokenKind.LBRACKET && /[ \t]/.test(source[start] ?? '');
    withComments(token).forEach((part, i) => visit(part, opensSettingList && i === 0));
  }

  return new Report(edits);
}

function withComments (token: SyntaxToken): SyntaxToken[] {
  return [
    ...token.leadingTrivia.filter(isComment),
    token,
    ...token.trailingTrivia.filter(isComment),
  ];
}

// These two run up to the line feed, so they can end in spaces or a carriage return
function contentEnd (token: SyntaxToken, source: string): number {
  if (token.kind !== SyntaxTokenKind.SINGLE_LINE_COMMENT && token.kind !== SyntaxTokenKind.FRONT_MATTER) return token.end;
  return token.start + source.slice(token.start, token.end).trimEnd().length;
}

function isContinuation (token: SyntaxToken, enclosing: SyntaxTokenKind | undefined, statements: Set<number>): boolean {
  if (enclosing !== undefined && enclosing !== SyntaxTokenKind.LBRACE) return false;
  return !isComment(token)
    && token.kind !== SyntaxTokenKind.LBRACE
    && token.kind !== SyntaxTokenKind.FRONT_MATTER
    && !statements.has(token.start);
}

function spaceBetween (previous: SyntaxToken, token: SyntaxToken, gap: string): string {
  if (previous.kind === SyntaxTokenKind.LBRACE && token.kind === SyntaxTokenKind.RBRACE) return gap && ' ';
  if (previous.kind === SyntaxTokenKind.LBRACE || token.kind === SyntaxTokenKind.RBRACE) return ' ';
  if (OPENING.includes(previous.kind) || CLOSING.includes(token.kind)) return '';

  if (token.kind === SyntaxTokenKind.COMMA || token.kind === SyntaxTokenKind.COLON) return '';
  if (previous.kind === SyntaxTokenKind.COMMA || previous.kind === SyntaxTokenKind.COLON) return ' ';
  if (token.kind === SyntaxTokenKind.LBRACE) return ' ';

  // Elsewhere a space can carry meaning (`int[]` and `int [pk]`, also with a comment in between),
  // so none is added or dropped
  return gap && ' ';
}

// Offsets where an element or a line of a block starts
function statementStarts (ast: ProgramNode): Set<number> {
  const starts = new Set<number>();

  const visit = (node: SyntaxNode) => {
    if (node instanceof ProgramNode || node instanceof BlockExpressionNode) {
      node.body.forEach((child) => starts.add(child.start));
    }
    getMemberChain(node).forEach((child) => {
      if (child instanceof SyntaxNode) visit(child);
    });
  };
  visit(ast);

  return starts;
}
