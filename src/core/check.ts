/* The transcription check: how a program typed by hand compares with the
 * sample it copies, token by token and, within a token, character by
 * character. Pure; view.ts turns what it returns into what the shell shows.
 *
 * Two programs are the same when their tokens are, in the language's own
 * reading of them, layout tokens included. So spacing counts only where the
 * language reads it (between two words, and inside a string); a line break
 * counts only where it ends a statement, as in Python and Go; indentation
 * counts in Python, by its levels, not its width, so two spaces copy four;
 * and comments do not count at all, so a learner may type them or leave
 * them out. A program typed so far is checked as a prefix of the sample:
 * its last token may still be half typed.
 *
 * Only the first mistake is reported. What follows it is not checked until
 * it is fixed, as in a typing tutor.
 *
 * Where the learner is typing is the cursor, not the end of the text. An
 * editor puts text ahead of the cursor before it is typed: the `)` it closes
 * a `(` with, the `}` and the blank line Enter leaves between braces. What
 * follows the cursor counts as long as it agrees with the sample; where it
 * stops agreeing, with nothing but space and comments between the cursor
 * and there, it is what is not written yet, not a mistake.
 */

import { codeTokens, isLayout, type Syntax, type Token } from './tokens';

export type CheckState = 'empty' | 'typing' | 'error' | 'done';

export interface Mistake {
  /** Offsets in the typed text of what is marked as wrong. */
  from: number;
  to: number;
  message: string;
}

export interface Check {
  state: CheckState;
  /** How many of the sample's tokens are typed in full. */
  matched: number;
  /** How many tokens the sample has. */
  total: number;
  /** Offset in the sample of the next thing to type, or null once it is all typed. */
  next: number | null;
  mistake: Mistake | null;
  /** Offset in the typed text of the end of the last token typed in full and right. */
  okUntil: number;
}

/** The sample's tokens; in a language that reads line breaks, ending with
 *  the end of its last line, which the sample's text may leave out. */
function sampleTokens(syntax: Syntax, sample: string): Token[] {
  const tokens = codeTokens(syntax, sample);
  const last = tokens[tokens.length - 1];
  if (syntax.lineBreaks && last && last.kind !== 'newline') {
    tokens.push({ kind: 'newline', text: '', start: sample.length, end: sample.length });
  }
  return tokens;
}

/** A character as a learner reads it in a message. */
export function describeChar(c: string | undefined): string {
  if (c === undefined || c === '') return 'the end of the program';
  if (c === '\n') return 'a line break';
  if (c === '\t') return 'a tab';
  if (/\s/.test(c)) return 'a space';
  return `\`${c}\``;
}

function describeText(text: string): string {
  const shown = text.split('\n')[0]!;
  return shown.length > 24 || shown.length < text.length ? `\`${shown.slice(0, 24)}…\`` : `\`${shown}\``;
}

/** Where the expected character sits: " in `forward`" when it is one of a
 *  longer token, " after `x`" when it comes after the token, and after the
 *  token before when it is a token of its own. */
function whereInToken(text: string, i: number, before: Token | undefined): string {
  if (i >= text.length) return ` after ${describeText(text)}`;
  if (text.length > 1) return ` in ${describeText(text)}`;
  return before && !isLayout(before) ? ` after ${describeText(before.text)}` : '';
}

/** Whether `token` is the start of a comment opener, but not all of it:
 *  Lua's `-` on the way to `--`. */
function mayBeComment(syntax: Syntax, token: Token): boolean {
  return syntax.commentOpeners.some((o) => o.length > token.text.length && o.startsWith(token.text));
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** How far `typed` has got in copying `sample`, in the language whose
 *  syntax is `syntax`, with the cursor at offset `cursor` in `typed`. Both
 *  use `\n` line breaks. */
export function checkTranscription(syntax: Syntax, sample: string, typed: string, cursor = typed.length): Check {
  const whole = checkPrefix(syntax, sample, typed);
  if (whole.state !== 'error' || cursor >= typed.length) return whole;
  // Nothing is left to write once what is before the cursor has a mistake
  // or is the whole sample.
  const written = checkPrefix(syntax, sample, typed.slice(0, cursor));
  const writing = written.state === 'typing' || written.state === 'empty';
  return writing && isUnwritten(syntax, typed, cursor, whole.mistake!.from) ? written : whole;
}

/** Whether a mistake at offset `from` in `typed` is only where the text the
 *  editor put ahead of `cursor` stops agreeing with the sample: whether no
 *  code lies between the cursor and the mistake. The cursor may be inside a
 *  token, as between the quotes of `""`; only the part of it ahead counts. */
function isUnwritten(syntax: Syntax, typed: string, cursor: number, from: number): boolean {
  return !codeTokens(syntax, typed).some((t) => !isLayout(t) && Math.max(t.start, cursor) < Math.min(t.end, from));
}

/** How far `typed` has got in copying `sample`, the end of `typed` being
 *  where the learner is typing. */
function checkPrefix(syntax: Syntax, sample: string, typed: string): Check {
  const want = sampleTokens(syntax, sample);
  const got = codeTokens(syntax, typed);
  const total = want.length;
  const result = (fields: Partial<Check> & Pick<Check, 'state'>): Check => ({
    matched: 0,
    total,
    next: want[0]?.start ?? null,
    mistake: null,
    okUntil: 0,
    ...fields,
  });

  if (got.length === 0) return result({ state: total === 0 ? 'done' : 'empty' });

  let okUntil = 0;
  for (let k = 0; k < got.length; k++) {
    const g = got[k]!;
    const w = want[k];
    const fail = (from: number, to: number, message: string, next = w?.start ?? null): Check =>
      result({ state: 'error', matched: k, next, okUntil, mistake: { from, to, message } });

    const atEnd = k === got.length - 1 && g.end === typed.length;
    if (atEnd && mayBeComment(syntax, g) && !w?.text.startsWith(g.text)) {
      // What is typed last may be the start of a comment: wait and see.
      return w
        ? result({ state: 'typing', matched: k, next: w.start, okUntil })
        : result({ state: 'done', matched: total, next: null, okUntil });
    }

    if (!w) {
      const lastCode = want.findLast((t) => !isLayout(t));
      const where = lastCode ? `after ${describeText(lastCode.text)}` : 'here';
      return fail(g.start, typed.length, `The sample ends ${where}, but ${describeText(g.text)} follows.`);
    }

    if (isLayout(g) || isLayout(w)) {
      if (g.kind === w.kind) {
        okUntil = g.end;
        continue;
      }
      const mistake = layoutMistake(got, k, w, k === total - 1);
      return fail(mistake.from, mistake.to, mistake.message);
    }

    const i = commonPrefix(g.text, w.text);
    if (i === g.text.length && i === w.text.length) {
      okUntil = g.end;
      continue;
    }
    if (i === g.text.length && atEnd) {
      // Still typing this token.
      return result({ state: 'typing', matched: k, next: w.start + i, okUntil });
    }
    const rest = typed.slice(g.start);
    if (sample.startsWith(rest, w.start)) {
      // The end of the text, half typed, reads as other tokens than it will
      // once it is finished, as Rust's `'a` (a lifetime) on the way to `'a'`
      // (a character), `' ` on the way to `' '`, or `1.` on the way to
      // `1..n`. It is still the sample's own text, so it is still being
      // typed.
      return result({ state: 'typing', matched: k, next: w.start + rest.length, okUntil });
    }

    // The first character that differs: inside the typed token, or just
    // after it if it stopped short. What is marked is the rest of the token
    // from there; or, for a token that stopped short, the character after
    // it, or the token itself if what follows is space (a line break could
    // not be seen marked).
    const expectedChar = i < w.text.length ? w.text[i] : sample[w.end];
    const foundChar = i < g.text.length ? g.text[i] : typed[g.end];
    const [from, to] =
      i < g.text.length ? [g.start + i, g.end] : /\s/.test(foundChar ?? '') ? [g.start, g.end] : [g.end, g.end + 1];
    return fail(
      from,
      to,
      `Expected ${describeChar(expectedChar)}${whereInToken(w.text, i, want[k - 1])}, but found ${describeChar(foundChar)}.`,
      w.start + Math.min(i, w.text.length),
    );
  }

  // In a language that reads line breaks, the sample's last token is the end
  // of its last line, which need not be typed.
  const done = got.length >= total - (syntax.lineBreaks ? 1 : 0);
  return result({
    state: done ? 'done' : 'typing',
    matched: done ? total : got.length,
    next: done ? null : want[got.length]!.start,
    okUntil,
  });
}

/** The mistake where the typed token `got[k]` and the sample's `w` differ,
 *  and one of them is a layout token: a line that ends too soon or not at
 *  all, or is indented wrong. `last` says `w` is the end of the sample. */
function layoutMistake(got: Token[], k: number, w: Token, last: boolean): Mistake {
  const g = got[k]!;
  const before = got[k - 1];
  const after = got[k + 1];
  const mark = (t: Token): Mistake => ({ from: t.start, to: t.end, message: '' });
  // A layout token is its line's indentation, which is empty when the line
  // is not indented: then the code after it is marked instead.
  const markIndentation = (): Mistake => (g.end > g.start || !after ? mark(g) : mark(after));
  const at = (where: Mistake, message: string): Mistake => ({ ...where, message });

  if (g.kind === 'badindent') {
    return at(markIndentation(), 'This line’s indentation does not line up with any line above it.');
  }
  if (w.kind === 'newline') {
    const message = last
      ? `The sample ends after ${describeText(before?.text ?? '')}, but ${describeText(g.text)} follows.`
      : `Expected the line to end after ${describeText(before?.text ?? '')}, but found ${describeText(g.text)}.`;
    return at(isLayout(g) ? markIndentation() : mark(g), message);
  }
  if (g.kind === 'newline') {
    return at(before ? mark(before) : mark(g), `Expected ${describeText(w.text)} after ${describeText(before?.text ?? '')}, but the line ended.`);
  }
  if (w.kind === 'indent') {
    return at(g.kind === 'dedent' ? markIndentation() : mark(g), 'This line should be indented more than the line above.');
  }
  if (w.kind === 'dedent') {
    return at(g.kind === 'indent' ? markIndentation() : mark(g), 'This line should be indented less.');
  }
  if (g.kind === 'indent') {
    return at(markIndentation(), `This line is indented too far: expected ${describeText(w.text)} further left.`);
  }
  return at(markIndentation(), `This line is not indented far enough: expected ${describeText(w.text)} further right.`);
}
