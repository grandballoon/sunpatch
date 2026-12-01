/* Lua's tokens. Lua reads no layout: line breaks and indentation are spacing.
 *
 * Long brackets (`[[ ]]`, `[==[ ]==]`) make long strings, and after `--`
 * long comments; a comment without one runs to the end of its line.
 */

import type { Token } from '../tokens';
import { matchEnd, operators, pattern, quoted, scanner, shebang, spacing, type Rule } from './scan';

/** The length of a long bracket opening at `at` (`[[`, `[==[`), or 0. */
function longOpen(src: string, at: number): number {
  return Math.max(0, matchEnd(/\[=*\[/y, src, at) - at);
}

/** Where a long bracket opened at `at` ends: after its closing, with as many
 *  `=` as its opening, or at the end of the text if it never closes. */
function longEnd(src: string, at: number): number {
  const open = longOpen(src, at);
  const close = `]${'='.repeat(open - 2)}]`;
  const end = src.indexOf(close, at + open);
  return end < 0 ? src.length : end + close.length;
}

const comment: Rule = {
  kind: 'comment',
  read: (src, at) => {
    if (!src.startsWith('--', at)) return -1;
    if (longOpen(src, at + 2)) return longEnd(src, at + 2);
    const end = src.indexOf('\n', at);
    return end < 0 ? src.length : end;
  },
};

const longString: Rule = { kind: 'string', read: (src, at) => (longOpen(src, at) ? longEnd(src, at) : -1) };

export const luaTokens: (src: string) => Token[] = scanner([
  spacing,
  shebang,
  comment,
  pattern('name', /[A-Za-z_][A-Za-z0-9_]*/y),
  pattern(
    'number',
    /0[xX][0-9a-fA-F]*(?:\.[0-9a-fA-F]*)?(?:[pP][+-]?\d*)?|(?:\d+(?:\.(?!\.)\d*)?|\.\d+)(?:[eE][+-]?\d*)?/y,
  ),
  quoted('"', true),
  quoted("'", true),
  longString,
  operators(['...', '..', '==', '~=', '<=', '>=', '<<', '>>', '//', '::']),
]);
