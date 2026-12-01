/* A lexer built from rules, for the languages whose tokens can be read one at
 * a time from where the last one ended. (Python reads its indentation, and
 * has a lexer of its own.)
 *
 * Each rule reads one kind of token at an offset, or nothing. The rules are
 * tried in order, the first that reads something wins, and a character no
 * rule reads is an operator of its own, so the lexer never fails.
 */

import type { Token, TokenKind } from '../tokens';

export interface Rule {
  /** The kind of token the rule reads, or null for what is skipped: spacing. */
  kind: TokenKind | null;
  /** Where what the rule reads at `at` ends, or -1 when it reads nothing
   *  there. `previous` is the last token read that is not a comment, for the
   *  rules that depend on it (a `/` that starts a regular expression). */
  read(src: string, at: number, previous: Token | undefined): number;
}

/** A lexer that reads with `rules`. */
export function scanner(rules: readonly Rule[]): (src: string) => Token[] {
  return (src) => {
    const tokens: Token[] = [];
    let previous: Token | undefined;
    const push = (kind: TokenKind, start: number, end: number): void => {
      const token = { kind, text: src.slice(start, end), start, end };
      tokens.push(token);
      if (kind !== 'comment') previous = token;
    };
    let i = 0;
    next: while (i < src.length) {
      for (const rule of rules) {
        const end = Math.min(src.length, rule.read(src, i, previous));
        if (end > i) {
          if (rule.kind) push(rule.kind, i, end);
          i = end;
          continue next;
        }
      }
      const end = i + String.fromCodePoint(src.codePointAt(i)!).length;
      push('op', i, end);
      i = end;
    }
    return tokens;
  };
}

/** Where a match of the sticky `pattern` at `at` ends, or -1. */
export function matchEnd(pattern: RegExp, src: string, at: number): number {
  pattern.lastIndex = at;
  const m = pattern.exec(src);
  return m && m[0].length > 0 ? at + m[0].length : -1;
}

/** A rule for what `pattern`, which must be sticky, matches. */
export function pattern(kind: TokenKind | null, re: RegExp): Rule {
  if (!re.sticky) throw new Error(`${re} must be sticky`);
  return { kind, read: (src, at) => matchEnd(re, src, at) };
}

/** Spacing, which is skipped. */
export const spacing = pattern(null, /\s+/y);

/** A comment from any of `openers` to the end of its line. */
export function lineComment(...openers: string[]): Rule {
  return {
    kind: 'comment',
    read: (src, at) => {
      if (!openers.some((o) => src.startsWith(o, at))) return -1;
      const end = src.indexOf('\n', at);
      return end < 0 ? src.length : end;
    },
  };
}

/** A comment from `open` to `close`, which may hold comments of its own when
 *  they `nest`, and which runs to the end of the text when it never closes. */
export function blockComment(open: string, close: string, nest = false): Rule {
  return { kind: 'comment', read: (src, at) => (src.startsWith(open, at) ? blockEnd(src, at, open, close, nest) : -1) };
}

/** Where a block that opens at `at` ends: after its `close`, or at the end
 *  of the text. */
export function blockEnd(src: string, at: number, open: string, close: string, nest: boolean): number {
  let depth = 0;
  let j = at;
  while (j < src.length) {
    if (src.startsWith(open, j) && (nest || depth === 0)) {
      depth++;
      j += open.length;
    } else if (src.startsWith(close, j)) {
      depth--;
      j += close.length;
      if (depth === 0) return j;
    } else {
      j++;
    }
  }
  return src.length;
}

/** The longest of `ops` at the offset. */
export function operators(ops: readonly string[]): Rule {
  const longestFirst = [...ops].sort((a, b) => b.length - a.length);
  return {
    kind: 'op',
    read: (src, at) => {
      const op = longestFirst.find((o) => src.startsWith(o, at));
      return op ? at + op.length : -1;
    },
  };
}

/** Where a string whose opening quote is at `open` ends: after its closing
 *  `quote`, with a backslash escaping the character after it; or, when it
 *  never closes, before the line break that cuts it off if it is `oneLine`,
 *  or else at the end of the text. */
export function quotedEnd(src: string, open: number, quote: string, oneLine: boolean): number {
  let j = open + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') j += 2;
    else if (c === quote) return j + 1;
    else if (c === '\n' && oneLine) return j;
    else j++;
  }
  return src.length;
}

/** A string between `quote`s, with backslash escapes. */
export function quoted(quote: string, oneLine: boolean): Rule {
  return { kind: 'string', read: (src, at) => (src[at] === quote ? quotedEnd(src, at, quote, oneLine) : -1) };
}

/** A line starting `#!` at the very start of the text, as Unix runs a script. */
export const shebang: Rule = {
  kind: 'comment',
  read: (src, at) => (at === 0 && src.startsWith('#!') && src[2] !== '[' ? lineEnd(src, 0) : -1),
};

function lineEnd(src: string, at: number): number {
  const end = src.indexOf('\n', at);
  return end < 0 ? src.length : end;
}
