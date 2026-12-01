/* The sample's lines, split into pieces to colour: a light highlighter for
 * the sidebar, which cannot reach the editor's own. It colours by token
 * kind, and names by the language's words (languages.ts). Pure.
 */

import type { Language, Words } from './languages';
import { isLayout, type Token } from './tokens';

export type SegmentKind =
  | 'plain'
  | 'keyword'
  | 'constant'
  | 'builtin'
  | 'function'
  | 'class'
  | 'string'
  | 'number'
  | 'comment'
  | 'op';

export interface Segment {
  text: string;
  kind: SegmentKind;
}

function nameKind(words: Words, tokens: Token[], n: number): SegmentKind {
  const text = tokens[n]!.text;
  const previous = tokens[n - 1]?.text ?? '';
  const next = tokens[n + 1]?.text ?? '';
  if (words.keywords.has(text)) return 'keyword';
  if (words.constants.has(text) || (words.constantPrefix && text.startsWith(words.constantPrefix))) return 'constant';
  if (words.functionAfter.has(previous)) return 'function';
  if (words.typeAfter.has(previous)) return 'class';
  if (words.builtins.has(text)) return 'builtin';
  if (words.lisp ? previous === '(' : words.callMarks.includes(next)) return 'function';
  if (words.capitalizedTypes && /^\p{Lu}/u.test(text)) return 'class';
  return 'plain';
}

let last: { language: Language; src: string; lines: Segment[][] } | null = null;

/** The sample's lines, each as the pieces to colour, every character kept.
 *  The sample is the same at every keystroke, so the last answer is kept. */
export function highlightLines(language: Language, src: string): Segment[][] {
  if (last?.language !== language || last.src !== src) last = { language, src, lines: highlight(language, src) };
  return last.lines;
}

function highlight(language: Language, src: string): Segment[][] {
  const tokens = language.tokens(src).filter((t) => !isLayout(t));
  const lines: Segment[][] = [[]];
  const add = (text: string, kind: SegmentKind): void => {
    text.split('\n').forEach((piece, n) => {
      if (n > 0) lines.push([]);
      if (piece) lines[lines.length - 1]!.push({ text: piece, kind });
    });
  };
  const code = tokens.filter((t) => t.kind !== 'comment');
  let at = 0;
  let c = 0; // the token's place among the code tokens
  for (const t of tokens) {
    add(src.slice(at, t.start), 'plain');
    let kind: SegmentKind;
    if (t.kind === 'name') kind = nameKind(language.words, code, c);
    else kind = t.kind as 'number' | 'string' | 'op' | 'comment';
    if (t.kind !== 'comment') c++;
    add(t.text, kind);
    at = t.end;
  }
  add(src.slice(at), 'plain');
  return lines;
}
