/* Clojure's tokens. Clojure reads no layout, and a comma is spacing too, so
 * `[1, 2]` copies `[1 2]`.
 *
 * Symbols and keywords (`:name`) are names. A character (`\a`, `\newline`)
 * is a string, as is a regular expression (`#"…"`). The reader's macros
 * (`'`, `@`, `#{`, `#(`, `~@` and the rest) are operators.
 */

import type { Token } from '../tokens';
import { lineComment, operators, pattern, quotedEnd, scanner, shebang, type Rule } from './scan';

const string: Rule = {
  kind: 'string',
  read: (src, at) => {
    const open = src[at] === '#' && src[at + 1] === '"' ? at + 1 : at;
    return src[open] === '"' ? quotedEnd(src, open, '"', false) : -1;
  },
};

export const clojureTokens: (src: string) => Token[] = scanner([
  pattern(null, /[\s,]+/y),
  shebang,
  lineComment(';'),
  string,
  pattern('string', /\\(?:[\p{L}\p{Nd}]+|.)?/suy),
  pattern('number', /[+-]?\d[\p{L}\p{Nd}_.\/+-]*/uy),
  pattern('name', /[^\s,()[\]{}"'`~^@;\\#\d][^\s,()[\]{}"`~^@;\\]*/uy),
  operators(['#{', '#(', "#'", '#_', '#?@', '#?', '#:', '#^', '#=', '##', '~@']),
]);
