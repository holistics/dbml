import { isNil } from 'lodash-es';

interface ParserContext {
  start: { start: number; stop: number; tokenIndex: number; getInputStream: () => { getText: (a: number, b: number) => string } };
  stop: { stop: number; tokenIndex: number };
  parser: { getTokenStream: () => { get: (i: number) => Token } };
}

interface Token {
  type: number;
  text: string;
}

// Reconstruct the source text of a parser rule from its start/stop offsets
export function getOriginalText (ctx: ParserContext): string | undefined {
  const a = ctx.start.start;
  const b = ctx.stop.stop;

  if (isNil(a) || isNil(b)) return undefined;

  const input = ctx.start.getInputStream();
  return input.getText(a, b);
}

// Reconstruct source text token by token, replacing comments with a space
// @param ctx - the ANTLR parser rule context
// @param isCommentToken - returns true for tokens that should become a space
// @param transformToken - optional per-token text rewrite (e.g. stripping backtick quotes)
export function getOriginalTextWithoutComment (
  ctx: ParserContext,
  isCommentToken: (token: Token) => boolean,
  transformToken?: (token: Token, text: string) => string,
): string {
  const tokens = ctx.parser.getTokenStream();
  let text = '';
  for (let i = ctx.start.tokenIndex; i <= ctx.stop.tokenIndex; i += 1) {
    const token = tokens.get(i);
    let piece = isCommentToken(token) ? ' ' : token.text;
    if (transformToken) piece = transformToken(token, piece);
    text += /\s$/.test(text) ? piece.trimStart() : piece;
  }
  return text;
}
