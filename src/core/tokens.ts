/* Tokens, as the transcription check compares them, whatever the language.
 *
 * Each language's lexer (lex/*.ts) turns text into tokens. A lexer is pure
 * and never fails: an unclosed string stops where the language would stop
 * reading it, and a character the language does not know is an operator of
 * its own. A program typed so far is half a program, and must still
 * tokenize.
 *
 * Besides the tokens a reader sees, some languages read the layout of the
 * lines, so there are layout tokens too:
 *
 *  - `newline` ends a statement at a line break: in Python, every logical
 *    line with code on it; in Go, where Go puts a semicolon.
 *  - `indent`, `dedent` and `badindent` are Python's indentation (see
 *    lex/python.ts).
 *
 * A lexer makes no layout at the end of the text, which may be a program
 * still being typed.
 */

export type TokenKind =
  | 'name'
  | 'number'
  | 'string'
  | 'op'
  | 'comment'
  | 'newline'
  | 'indent'
  | 'dedent'
  | 'badindent';

export interface Token {
  kind: TokenKind;
  text: string;
  /** Offsets into the text: `text === src.slice(start, end)`. */
  start: number;
  end: number;
}

const LAYOUT: ReadonlySet<TokenKind> = new Set(['newline', 'indent', 'dedent', 'badindent']);

/** Whether a token is one of the layout tokens rather than one a reader sees. */
export function isLayout(token: Token): boolean {
  return LAYOUT.has(token.kind);
}

/** What the check needs to know of a language. */
export interface Syntax {
  /** Every token of a text, comments included, in order. */
  tokens(src: string): Token[];
  /** Whether a line break can end a statement, so the lexer makes `newline`
   *  tokens, and the sample ends with the end of its last line. */
  lineBreaks: boolean;
  /** What starts a comment. A typed `-` may be the start of a Lua `--`
   *  comment, so it waits to be seen. */
  commentOpeners: readonly string[];
}

/** The tokens that count: every token but comments. */
export function codeTokens(syntax: Syntax, src: string): Token[] {
  return syntax.tokens(src).filter((t) => t.kind !== 'comment');
}
