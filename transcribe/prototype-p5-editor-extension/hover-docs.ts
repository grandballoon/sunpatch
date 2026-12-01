/* PROTOTYPE. What the pop-up documentation shows for a place in a sketch.
 * Pure: the sketch's text, an offset and the reference in; what to show out.
 *
 * Only a p5.js global, read as a name in the code, gets a pop-up: not a
 * word in a string or a comment, and not a property, as the `x` of `this.x`
 * or the `add` of `v.add()`, which may be anything's. A sketch that
 * declares a name of its own, as `let size`, shadows the global, so it gets
 * none either; except `setup`, `draw` and the other functions p5.js calls,
 * which a sketch declares to be called. */

import { languageOf } from '../src/core/languages';
import { codeTokens } from '../src/core/tokens';

export interface Doc {
  kind: 'function' | 'variable';
  signatures: string[];
  description: string;
  params: { name: string; text: string }[];
  returns: string | null;
}

export type Reference = Readonly<Record<string, Doc>>;

export interface Hover {
  name: string;
  /** Offsets of the name in the text. */
  from: number;
  to: number;
  doc: Doc;
  url: string;
}

const javascript = languageOf('sketch.js')!;

/** The functions p5.js calls, which a sketch declares rather than calls. */
const CALLED_BY_P5 = new Set([
  'setup',
  'draw',
  'preload',
  'windowResized',
  'mousePressed',
  'mouseReleased',
  'mouseClicked',
  'mouseMoved',
  'mouseDragged',
  'doubleClicked',
  'mouseWheel',
  'keyPressed',
  'keyReleased',
  'keyTyped',
  'touchStarted',
  'touchMoved',
  'touchEnded',
  'deviceMoved',
  'deviceTurned',
  'deviceShaken',
]);

const DECLARES = new Set(['let', 'const', 'var', 'function', 'class']);

/** The pop-up for the place `offset` in `text`, or null for none. */
export function hoverAt(reference: Reference, text: string, offset: number): Hover | null {
  const tokens = codeTokens(javascript, text);
  const i = tokens.findIndex((t) => t.start <= offset && offset < t.end);
  const token = tokens[i];
  if (!token || token.kind !== 'name') return null;
  const doc = Object.hasOwn(reference, token.text) ? reference[token.text]! : null;
  if (!doc) return null;
  const before = tokens[i - 1];
  if (before?.text === '.' || before?.text === '?.') return null;
  if (!CALLED_BY_P5.has(token.text) && declares(tokens, token.text)) return null;
  return { name: token.text, from: token.start, to: token.end, doc, url: referenceUrl(token.text) };
}

/** Whether the sketch declares `name` itself, as a variable, function,
 *  class or parameter. A parameter is told by sitting in a function's
 *  parentheses, which is enough for a sketch. */
function declares(tokens: ReturnType<typeof codeTokens>, name: string): boolean {
  let depth = 0;
  let inParams = false;
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k]!;
    if (t.kind === 'name' && DECLARES.has(t.text) && tokens[k + 1]?.text === name) return true;
    if (t.text === '(' && (tokens[k - 1]?.text === 'function' || tokens[k - 2]?.text === 'function')) {
      inParams = true;
      depth = 0;
    }
    if (inParams) {
      if (t.text === '(') depth++;
      else if (t.text === ')' && --depth === 0) inParams = false;
      else if (t.kind === 'name' && t.text === name && depth === 1) return true;
    }
  }
  return false;
}

export function referenceUrl(name: string): string {
  return `https://p5js.org/reference/p5/${encodeURIComponent(name)}/`;
}

/** Reference text as runs of plain text and code, which it marks with backticks. */
export function textRuns(text: string): { code: boolean; text: string }[] {
  return text
    .split('`')
    .map((run, i) => ({ code: i % 2 === 1, text: run }))
    .filter((run) => run.text !== '');
}
