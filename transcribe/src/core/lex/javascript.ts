/* JavaScript's tokens, which are TypeScript's too. Line breaks are spacing
 * here: where JavaScript would put in a semicolon, the sample's own
 * semicolons are what is typed.
 *
 * A template literal is one string token, the code in its `${}` fields
 * included, as Python's f-strings are. A `/` starts a regular expression
 * where a value is expected, and divides where one has just been.
 */

import type { Token } from '../tokens';
import { blockComment, blockEnd, lineComment, operators, pattern, quoted, quotedEnd, scanner, shebang, spacing, type Rule } from './scan';

/** Where a template literal whose backtick is at `at` ends: after its
 *  closing backtick, or at the end of the text. */
function templateEnd(src: string, at: number): number {
  let j = at + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') j += 2;
    else if (c === '`') return j + 1;
    else if (c === '$' && src[j + 1] === '{') j = fieldEnd(src, j + 2);
    else j++;
  }
  return src.length;
}

/** Where the code of a `${}` field that starts at `at` ends: after its
 *  closing brace. Braces nest, and strings, templates and comments in it are
 *  read whole, so a brace in them does not count. */
function fieldEnd(src: string, at: number): number {
  let depth = 0;
  let j = at;
  while (j < src.length) {
    const c = src[j]!;
    if (c === '"' || c === "'") j = quotedEnd(src, j, c, true);
    else if (c === '`') j = templateEnd(src, j);
    else if (src.startsWith('//', j)) j = src.indexOf('\n', j) < 0 ? src.length : src.indexOf('\n', j);
    else if (src.startsWith('/*', j)) j = blockEnd(src, j, '/*', '*/', false);
    else if (c === '}' && depth === 0) return j + 1;
    else {
      if (c === '{') depth++;
      else if (c === '}') depth--;
      j++;
    }
  }
  return src.length;
}

const template: Rule = { kind: 'string', read: (src, at) => (src[at] === '`' ? templateEnd(src, at) : -1) };

/** Words after which a value comes, so a `/` starts a regular expression. */
const BEFORE_VALUE = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield',
  'await',
]);

/** Whether a `/` after `previous` starts a regular expression. */
function regexAllowed(previous: Token | undefined): boolean {
  if (!previous) return true;
  if (previous.kind === 'name') return BEFORE_VALUE.has(previous.text);
  if (previous.kind === 'op') return ![')', ']', '}', '++', '--'].includes(previous.text);
  return false;
}

/** A regular expression literal: to its closing `/`, which a `/` in a
 *  character class does not close, and its flags; or to the end of its line
 *  if it never closes. */
const regex: Rule = {
  kind: 'string',
  read: (src, at, previous) => {
    if (src[at] !== '/' || src[at + 1] === '/' || src[at + 1] === '*' || !regexAllowed(previous)) return -1;
    let inClass = false;
    let j = at + 1;
    while (j < src.length) {
      const c = src[j];
      if (c === '\n') return j;
      if (c === '\\') j += 2;
      else if (c === '[') (inClass = true), j++;
      else if (c === ']') (inClass = false), j++;
      else if (c === '/' && !inClass) {
        j++;
        while (j < src.length && /[\p{ID_Continue}$]/u.test(src[j]!)) j++;
        return j;
      } else j++;
    }
    return src.length;
  },
};

export const javascriptTokens: (src: string) => Token[] = scanner([
  spacing,
  shebang,
  lineComment('//'),
  blockComment('/*', '*/'),
  pattern('name', /#?[\p{ID_Start}$_][\p{ID_Continue}$‌‍]*/uy),
  pattern('number', /0[xXoObB][\da-fA-F_]*n?|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?[\d_]*)?n?/y),
  quoted('"', true),
  quoted("'", true),
  template,
  regex,
  pattern('op', /\?\.(?!\d)/y),
  operators([
    '>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=',
    '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**',
    '<<', '>>',
  ]),
]);
