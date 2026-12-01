/* What the shell shows for a transcription, worked out from the sample's text
 * and the typed text. Pure. Everything the check reports as offsets comes out
 * here as lines and columns, which is how both the sidebar and the editor
 * count, so the shell never handles an offset.
 */

import { checkTranscription, type Check, type CheckState } from './check';
import { highlightLines, type Segment } from './highlight';
import type { Language } from './languages';
import { codeTokens, isLayout, type Syntax } from './tokens';

/** A place in a text, zero-based, as VS Code counts it. */
export interface Pos {
  line: number;
  ch: number;
}

/** done: all its code is typed. current: holds the next thing to type, or the
 *  mistake. todo: comes later. note: has no code (blank, or only a comment),
 *  so there is nothing on it to type. */
export type LineState = 'done' | 'current' | 'todo' | 'note';

export type { Segment, SegmentKind } from './highlight';

export interface SampleLine {
  text: string;
  state: LineState;
  segments: Segment[];
}

export interface TranscriptionView {
  state: CheckState;
  /** A one-line summary for the status: how it is going, or the mistake. */
  message: string;
  /** A short summary, for the status bar. */
  summary: string;
  /** How much of the sample is typed, from 0 to 1. */
  progress: number;
  lines: SampleLine[];
  /** The sample's line to type now, or null once it is all typed. */
  currentLine: number | null;
  /** The typed text's lines whose code is all typed and right. */
  okLines: number[];
  mistake: { start: Pos; end: Pos; message: string } | null;
}

/** `\r\n` and `\r` are line breaks, the same as `\n`. */
export function normalizeLineBreaks(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** Finds the line and column of offsets in `src`, each in time logarithmic
 *  in its number of lines, once the line starts are found. */
export function lineIndex(src: string): (offset: number) => Pos {
  const starts = [0];
  for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo, ch: offset - starts[lo]! };
  };
}

/** The line and column of one offset. */
export function posAt(src: string, offset: number): Pos {
  return lineIndex(src)(offset);
}

/** The lines of `src` that have code on them, a string over several lines
 *  counting for each of them. */
function codeLines(syntax: Syntax, src: string): Set<number> {
  const at = lineIndex(src);
  const lines = new Set<number>();
  for (const t of codeTokens(syntax, src)) {
    if (isLayout(t)) continue;
    const first = at(t.start).line;
    const last = at(Math.max(t.start, t.end - 1)).line;
    for (let l = first; l <= last; l++) lines.add(l);
  }
  return lines;
}

/** Each line of the sample, with its state. */
export function sampleLineStates(syntax: Syntax, sample: string, check: Check): LineState[] {
  const count = sample.split('\n').length;
  const code = codeLines(syntax, sample);
  const current = check.next === null ? count : posAt(sample, check.next).line;
  return Array.from({ length: count }, (_, line) =>
    !code.has(line) ? 'note' : line < current ? 'done' : line === current ? 'current' : 'todo',
  );
}

/** The typed text's lines whose code is all checked and right: each line
 *  with code, every token on it typed in full before `okUntil`. A line with
 *  a half typed token, or the mistake, is not right yet. */
export function typedOkLines(syntax: Syntax, typed: string, check: Check): number[] {
  const at = lineIndex(typed);
  const byLine = new Map<number, boolean>();
  for (const t of codeTokens(syntax, typed)) {
    if (isLayout(t)) continue;
    const line = at(t.start).line;
    byLine.set(line, (byLine.get(line) ?? true) && t.end <= check.okUntil);
  }
  return [...byLine].filter(([, ok]) => ok).map(([line]) => line);
}

function progressMessage(check: Check, states: LineState[]): { message: string; summary: string } {
  const code = states.filter((s) => s !== 'note').length;
  const done = states.filter((s) => s === 'done').length;
  switch (check.state) {
    case 'empty':
      return { message: 'Start typing the sample into the editor.', summary: `0/${code} lines` };
    case 'done':
      return { message: 'It matches the sample. Run it!', summary: 'Matches the sample' };
    case 'error':
      return { message: check.mistake!.message, summary: 'Mistake' };
    case 'typing':
      return { message: `${done} of ${code} lines typed · no mistakes so far`, summary: `${done}/${code} lines` };
  }
}

function mistakeLine(typed: string, check: Check): number | null {
  return check.mistake && posAt(typed, check.mistake.from).line;
}

/** Everything to show for `typed` copying `sample`, a program in `language`,
 *  in any line breaks, with the cursor at offset `cursor` in `typed`: what
 *  follows it may not be written yet. */
export function transcriptionView(
  language: Language,
  sampleText: string,
  typedText: string,
  cursor = typedText.length,
): TranscriptionView {
  const sample = normalizeLineBreaks(sampleText);
  const typed = normalizeLineBreaks(typedText);
  const check = checkTranscription(language, sample, typed, normalizeLineBreaks(typedText.slice(0, cursor)).length);
  const states = sampleLineStates(language, sample, check);
  const segments = highlightLines(language, sample);
  const text = sample.split('\n');
  const currentLine = states.indexOf('current');
  return {
    state: check.state,
    ...progressMessage(check, states),
    progress: check.total === 0 ? 1 : check.matched / check.total,
    lines: states.map((state, line) => ({ text: text[line]!, state, segments: segments[line] ?? [] })),
    currentLine: currentLine < 0 ? null : currentLine,
    // The mistake's line is never also ticked, even when it ends too soon
    // after code that is right.
    okLines: typedOkLines(language, typed, check).filter((line) => line !== mistakeLine(typed, check)),
    mistake: check.mistake && {
      start: posAt(typed, check.mistake.from),
      end: posAt(typed, check.mistake.to),
      message: check.mistake.message,
    },
  };
}
