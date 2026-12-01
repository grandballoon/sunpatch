/* Go's tokens. Go ends a statement at a line break by putting a semicolon
 * there, after a line whose last token is a name, a literal, one of the
 * keywords `break`, `continue`, `fallthrough` and `return`, or one of `++`,
 * `--`, `)`, `]` and `}`. Each such semicolon is a `newline` token here, at
 * the line break, so a line break counts where Go reads one, as in Python.
 * Semicolons typed out are `;` operators.
 *
 * A comment that holds a line break counts as one; a line comment ends at
 * its line break, which follows it.
 */

import type { Token } from '../tokens';
import { blockComment, lineComment, operators, pattern, quoted, scanner, spacing } from './scan';

const KEYWORDS = new Set([
  'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough', 'for', 'func', 'go', 'goto',
  'if', 'import', 'interface', 'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var',
]);
const ENDS_STATEMENT = new Set(['break', 'continue', 'fallthrough', 'return']);
const CLOSERS = new Set(['++', '--', ')', ']', '}']);

const lex = scanner([
  spacing,
  lineComment('//'),
  blockComment('/*', '*/'),
  pattern('name', /[\p{L}_][\p{L}\p{Nd}_]*/uy),
  pattern(
    'number',
    /(?:0[xX][\da-fA-F_]*(?:\.[\da-fA-F_]*)?(?:[pP][+-]?[\d_]*)?|0[oObB][\d_]*|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?[\d_]*)?)i?/y,
  ),
  quoted('"', true),
  quoted("'", true),
  pattern('string', /`[^`]*`?/y),
  operators([
    '<<=', '>>=', '&^=', '...', '&&', '||', '<-', '++', '--', '==', '!=', '<=', '>=', ':=', '+=', '-=', '*=', '/=', '%=',
    '&=', '|=', '^=', '<<', '>>', '&^',
  ]),
]);

/** Whether Go puts a semicolon after `token` at the end of its line. */
function endsStatement(token: Token): boolean {
  switch (token.kind) {
    case 'name':
      return !KEYWORDS.has(token.text) || ENDS_STATEMENT.has(token.text);
    case 'number':
    case 'string':
      return true;
    case 'op':
      return CLOSERS.has(token.text);
    default:
      return false;
  }
}

/** Go's tokens, with a `newline` token wherever Go puts a semicolon. */
export function goTokens(src: string): Token[] {
  const out: Token[] = [];
  let pending = false; // a semicolon goes in at the next line break
  let read = 0; // where the last token ended
  const semicolon = (at: number, text: string): void => {
    out.push({ kind: 'newline', text, start: at, end: at + text.length });
    pending = false;
  };
  /** Puts in a pending semicolon at a line break before `to`, if there is one. */
  const breakBefore = (to: number): void => {
    const at = src.indexOf('\n', read);
    if (pending && at >= 0 && at < to) semicolon(at, '\n');
  };

  for (const token of lex(src)) {
    breakBefore(token.start);
    out.push(token);
    read = token.end;
    if (token.kind !== 'comment') pending = endsStatement(token);
    else if (pending && token.text.includes('\n')) semicolon(token.end, '');
  }
  breakBefore(src.length);
  return out;
}
