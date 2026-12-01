/* Rust's tokens. Rust reads no layout: line breaks and indentation are
 * spacing. Block comments nest.
 *
 * A `'` starts a character (`'a'`, `'\n'`) when one character and a closing
 * quote follow it, and otherwise a lifetime or a label (`'a`), which is a
 * name. Strings may span lines; raw strings (`r#"…"#`) have no escapes and
 * close at a quote with as many `#` as they opened with.
 */

import type { Token } from '../tokens';
import { blockComment, lineComment, matchEnd, operators, pattern, quotedEnd, scanner, shebang, spacing, type Rule } from './scan';

const IDENT = /[\p{XID_Start}_][\p{XID_Continue}]*/uy;

/** A string, a byte string or a C string, raw or not, its prefix included. */
const string: Rule = {
  kind: 'string',
  read: (src, at) => {
    const prefix = matchEnd(/(?:b|c)?r#*"|(?:b|c)?"/y, src, at);
    if (prefix < 0) return -1;
    const hashes = src.slice(at, prefix).replace(/[^#]/g, '');
    const raw = src.slice(at, prefix).includes('r');
    if (!raw) return quotedEnd(src, prefix - 1, '"', false);
    const close = `"${hashes}`;
    const end = src.indexOf(close, prefix);
    return end < 0 ? src.length : end + close.length;
  },
};

/** A character or a byte (`b'a'`), or else a lifetime or label. */
const quote: Rule = {
  kind: 'string',
  read: (src, at) => {
    const open = src[at] === 'b' && src[at + 1] === "'" ? at + 1 : at;
    if (src[open] !== "'") return -1;
    if (src[open + 1] === '\\') return quotedEnd(src, open, "'", true);
    const c = src.codePointAt(open + 1);
    if (c === undefined || src[open + 1] === '\n') return open + 1;
    const after = open + 1 + String.fromCodePoint(c).length;
    if (src[after] === "'") return after + 1;
    return -1; // A lifetime: read as a name below.
  },
};

const lifetime = pattern('name', /'[\p{XID_Start}_][\p{XID_Continue}]*/uy);

export const rustTokens: (src: string) => Token[] = scanner([
  spacing,
  shebang,
  lineComment('//'),
  blockComment('/*', '*/', true),
  string,
  quote,
  lifetime,
  pattern('name', /r#[\p{XID_Start}_][\p{XID_Continue}]*/uy),
  { kind: 'name', read: (src, at) => matchEnd(IDENT, src, at) },
  pattern(
    'number',
    /(?:0[xX][\da-fA-F_]*|0[oO][0-7_]*|0[bB][01_]*|\d[\d_]*(?:\.(?![.\p{XID_Start}_])[\d_]*)?(?:[eE][+-]?[\d_]*)?)(?:[\p{XID_Start}_][\p{XID_Continue}]*)?/uy,
  ),
  operators([
    '>>=', '<<=', '...', '..=', '..', '::', '->', '=>', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=',
    '^=', '&=', '|=', '<<', '>>',
  ]),
]);
