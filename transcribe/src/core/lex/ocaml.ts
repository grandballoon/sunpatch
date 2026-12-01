/* OCaml's tokens. OCaml reads no layout: line breaks and indentation are
 * spacing.
 *
 * Comments `(* *)` nest, and a string inside one is read whole, as OCaml
 * reads it, so a `*)` in it does not close the comment. Strings may span
 * lines; quoted strings (`{|…|}`, `{id|…|id}`) have no escapes. A `'` starts
 * a character when one character (or an escape) and a closing quote follow
 * it, and is otherwise the quote of a type variable (`'a`). A run of
 * operator characters is one operator, as OCaml reads `|>` or `+.`.
 */

import type { Token } from '../tokens';
import { matchEnd, operators, pattern, quotedEnd, scanner, shebang, spacing, type Rule } from './scan';

/** Where a quoted string opening at `at` ends, or -1 if none opens there. */
function quotedStringEnd(src: string, at: number): number {
  const open = matchEnd(/\{[a-z_]*\|/y, src, at);
  if (open < 0) return -1;
  const close = `|${src.slice(at + 1, open - 1)}}`;
  const end = src.indexOf(close, open);
  return end < 0 ? src.length : end + close.length;
}

/** Where a comment opening at `at` ends, after the `*)` that closes it, the
 *  comments and strings in it read whole; or at the end of the text. */
function commentEnd(src: string, at: number): number {
  let depth = 0;
  let j = at;
  while (j < src.length) {
    if (src.startsWith('(*', j)) {
      depth++;
      j += 2;
    } else if (src.startsWith('*)', j)) {
      j += 2;
      if (--depth === 0) return j;
    } else if (src[j] === '"') {
      j = quotedEnd(src, j, '"', false);
    } else {
      const quotedString = quotedStringEnd(src, j);
      j = quotedString > 0 ? quotedString : j + 1;
    }
  }
  return src.length;
}

const comment: Rule = { kind: 'comment', read: (src, at) => (src.startsWith('(*', at) ? commentEnd(src, at) : -1) };

/** A character literal, or -1 for a `'` that quotes a type variable. */
const character: Rule = {
  kind: 'string',
  read: (src, at) => {
    if (src[at] !== "'") return -1;
    if (src[at + 1] === '\\') {
      const end = matchEnd(/'\\(?:[\\"'ntbr ]|\d{3}|x[\da-fA-F]{2}|o[0-3][0-7]{2}|u\{[\da-fA-F]+\})'?/y, src, at);
      return end < 0 ? at + 2 : end;
    }
    const c = src.codePointAt(at + 1);
    if (c === undefined) return -1;
    const after = at + 1 + String.fromCodePoint(c).length;
    return src[after] === "'" && src[at + 1] !== '\n' ? after + 1 : -1;
  },
};

export const ocamlTokens: (src: string) => Token[] = scanner([
  spacing,
  shebang,
  comment,
  { kind: 'string', read: quotedStringEnd },
  { kind: 'string', read: (src, at) => (src[at] === '"' ? quotedEnd(src, at, '"', false) : -1) },
  character,
  pattern('name', /[\p{L}_][\p{L}\p{Nd}_']*/uy),
  pattern(
    'number',
    /(?:0[xX][\da-fA-F_]*(?:\.[\da-fA-F_]*)?(?:[pP][+-]?[\d_]*)?|0[oO][0-7_]*|0[bB][01_]*|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?[\d_]*)?)[lLn]?/y,
  ),
  operators(['[|', '|]', '[<', '[>', '{<', '>}', ';;']),
  pattern('op', /[!$%&*+\-./:<=>?@^|~#]+/y),
]);
