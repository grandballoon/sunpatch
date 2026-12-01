/* Python's tokens, as Python's own tokenizer makes them (see ../tokens.ts).
 *
 * Python reads the layout of the lines, so there are layout tokens:
 *
 *  - `newline` ends a logical line that has code on it. Blank lines, lines
 *    with only a comment, line breaks inside brackets and lines joined by a
 *    backslash make none.
 *  - `indent` and `dedent` come before the first token of a line that is
 *    indented more, or less, than the line of code before it. They span the
 *    line's indentation, which may be empty for a dedent.
 *  - `badindent` is a dedent to a column no line above sits at, which Python
 *    refuses.
 *
 * Unlike Python's, it makes no dedents at the end of the text: the text may
 * be a program still being typed, which has not ended yet.
 */

import type { Token, TokenKind } from '../tokens';

const OPERATORS = [
  '**=', '//=', '>>=', '<<=', '...',
  '!=', '%=', '&=', '**', '*=', '+=', '-=', '->', '//', '/=', ':=', '<<', '<=', '==', '>=', '>>', '@=', '^=', '|=',
];

const NAME = /[\p{XID_Start}_][\p{XID_Continue}]*/uy;
const NUMBER = /0[xXoObB][0-9a-fA-F_]*|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?[\d_]*)?[jJ]?/y;
const STRING_PREFIXES = new Set(['r', 'u', 'f', 'b', 't', 'br', 'rb', 'fr', 'rf', 'tr', 'rt']);
const BLANK = new Set([' ', '\t', '\f', '\r']);

function stickyMatch(pattern: RegExp, src: string, at: number): string | null {
  pattern.lastIndex = at;
  return pattern.exec(src)?.[0] ?? null;
}

/** The length of a string prefix (`rb`, `f`) that opens a string at `at`, or
 *  -1 when what is there does not open a string. */
function stringPrefixAt(src: string, at: number): number {
  const c = src[at];
  if (c === '"' || c === "'") return 0;
  const name = stickyMatch(NAME, src, at);
  if (name === null || !STRING_PREFIXES.has(name.toLowerCase())) return -1;
  const quote = src[at + name.length];
  return quote === '"' || quote === "'" ? name.length : -1;
}

/** Where a string that starts at `at` (its prefix included) ends: after its
 *  closing quotes, or where Python stops reading it when it never closes. A
 *  one-line string stops before the line break that cuts it off; a triple
 *  quoted one runs to the end of the text. In an f-string (or t-string), the
 *  code in a replacement field may hold strings of its own, quoted the same
 *  way, as Python 3.12 allows. */
function stringEnd(src: string, at: number, prefixLength: number): number {
  const prefix = src.slice(at, at + prefixLength).toLowerCase();
  const formatted = prefix.includes('f') || prefix.includes('t');
  const open = at + prefixLength;
  const quote = src[open]!;
  const close = src.startsWith(quote.repeat(3), open) ? quote.repeat(3) : quote;
  const triple = close.length === 3;
  let j = open + close.length;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') {
      j += 2;
      continue;
    }
    if (c === '\n' && !triple) return j;
    if (src.startsWith(close, j)) return j + close.length;
    if (formatted && c === '{') {
      if (src[j + 1] === '{') j += 2;
      else j = fieldEnd(src, j + 1, triple);
      continue;
    }
    j++;
  }
  return src.length;
}

/** Where a replacement field whose code starts at `at` ends: after its
 *  closing brace, or at the line break that ends a one-line string around it,
 *  or at the end of the text. Brackets nest, and so do the braces of a
 *  nested field in the format spec (`{x:{width}}`). */
function fieldEnd(src: string, at: number, triple: boolean): number {
  let depth = 0;
  let j = at;
  while (j < src.length) {
    const c = src[j]!;
    if (c === '\n' && !triple) return j;
    const prefix = stringPrefixAt(src, j);
    if (prefix >= 0) {
      j = stringEnd(src, j, prefix);
      continue;
    }
    if (c === '}' && depth === 0) return j + 1;
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
    j += /[\p{XID_Start}_]/u.test(c) ? (stickyMatch(NAME, src, j)?.length ?? 1) : 1;
  }
  return src.length;
}

/** The width of a line's indentation, as Python counts it: a tab moves to
 *  the next multiple of eight, and a form feed starts over. */
function indentWidth(indentation: string): number {
  let column = 0;
  for (const c of indentation) {
    if (c === '\t') column = (Math.floor(column / 8) + 1) * 8;
    else if (c === '\f') column = 0;
    else if (c === ' ') column++;
  }
  return column;
}

/** Every token of `src`, comments included, in order. */
export function pythonTokens(src: string): Token[] {
  const tokens: Token[] = [];
  const indents = [0];
  let depth = 0; // brackets open
  let lineHasCode = false; // the logical line so far has a token on it
  let atLineStart = true;
  let i = 0;

  const push = (kind: TokenKind, start: number, end: number): void => {
    tokens.push({ kind, text: src.slice(start, end), start, end });
  };

  while (i < src.length) {
    if (atLineStart) {
      atLineStart = false;
      let j = i;
      while (j < src.length && BLANK.has(src[j]!)) j++;
      const first = src[j];
      const blank = first === undefined || first === '\n' || first === '#';
      if (depth === 0 && !lineHasCode && !blank) {
        const width = indentWidth(src.slice(i, j));
        if (width > indents[indents.length - 1]!) {
          indents.push(width);
          push('indent', i, j);
        } else if (indents.includes(width)) {
          while (width < indents[indents.length - 1]!) {
            indents.pop();
            push('dedent', i, j);
          }
        } else {
          // One badindent in place of the dedents, so it is what the line is.
          while (width < indents[indents.length - 1]!) indents.pop();
          indents.push(width);
          push('badindent', i, j);
        }
      }
      i = j;
      continue;
    }

    const c = src[i]!;
    if (c === '\n') {
      if (depth === 0 && lineHasCode) {
        push('newline', i, i + 1);
        lineHasCode = false;
      }
      i++;
      atLineStart = true;
      continue;
    }
    if (BLANK.has(c)) {
      i++;
      continue;
    }
    if (c === '#') {
      const lineEnd = src.indexOf('\n', i);
      const end = lineEnd < 0 ? src.length : lineEnd;
      push('comment', i, end);
      i = end;
      continue;
    }
    if (c === '\\') {
      // A backslash at the end of a line joins the next line to this one.
      let j = i + 1;
      while (src[j] === '\r') j++;
      if (src[j] === '\n') {
        i = j + 1;
        continue;
      }
    }

    lineHasCode = true;
    const prefix = stringPrefixAt(src, i);
    if (prefix >= 0) {
      const end = Math.min(src.length, stringEnd(src, i, prefix));
      push('string', i, end);
      i = end;
      continue;
    }
    const name = stickyMatch(NAME, src, i);
    if (name !== null) {
      push('name', i, i + name.length);
      i += name.length;
      continue;
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] ?? ''))) {
      const number = stickyMatch(NUMBER, src, i)!;
      push('number', i, i + number.length);
      i += number.length;
      continue;
    }
    const op = OPERATORS.find((o) => src.startsWith(o, i)) ?? c;
    if ('([{'.includes(op)) depth++;
    else if (')]}'.includes(op)) depth = Math.max(0, depth - 1);
    push('op', i, i + op.length);
    i += op.length;
  }
  return tokens;
}
