import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkTranscription as checkIn, describeChar } from './check';
import { languageOf } from './languages';

const python = languageOf('x.py')!;
const checkTranscription = (sample: string, typed: string) => checkIn(python, sample, typed);

const SAMPLE = 'def greet(name):\n    print("hi", name)\n\ngreet("Ada")\n';

/** The mistake's message and the typed text it marks. */
function mistake(sample: string, typed: string): [string, string] | null {
  const check = checkTranscription(sample, typed);
  return check.mistake && [check.mistake.message, typed.slice(check.mistake.from, check.mistake.to)];
}

test('nothing typed, a prefix, and all of it', () => {
  assert.equal(checkTranscription(SAMPLE, '').state, 'empty');
  assert.equal(checkTranscription(SAMPLE, '  \n\n').state, 'empty');
  const half = checkTranscription(SAMPLE, 'def greet(na');
  assert.equal(half.state, 'typing');
  assert.equal(half.next, 'def greet(na'.length);
  const done = checkTranscription(SAMPLE, SAMPLE);
  assert.deepEqual([done.state, done.matched, done.next], ['done', done.total, null]);
  assert.equal(checkTranscription('', '').state, 'done');
});

test('spacing, comments, blank lines and indentation width do not count', () => {
  const typed = '# mine\ndef greet( name ) :\n  print( "hi",\n         name )  # say it\ngreet ("Ada")';
  assert.equal(checkTranscription(SAMPLE, typed).state, 'done');
});

test('the last line need not end', () => {
  assert.equal(checkTranscription('x = 1\n', 'x = 1').state, 'done');
  assert.equal(checkTranscription('x = 1', 'x = 1\n').state, 'done');
});

test('a wrong character, inside a word and after one', () => {
  assert.deepEqual(mistake(SAMPLE, 'def grx'), ['Expected `e` in `greet`, but found `x`.', 'x']);
  assert.deepEqual(mistake(SAMPLE, 'def greet(name)x'), ['Expected `:` after `)`, but found `x`.', 'x']);
  assert.deepEqual(mistake('x = 1', '+'), ['Expected `x`, but found `+`.', '+']);
  assert.deepEqual(mistake(SAMPLE, 'def gre t'), ['Expected `e` in `greet`, but found a space.', 'gre']);
  assert.deepEqual(mistake(SAMPLE, 'define'), ['Expected a space after `def`, but found `i`.', 'ine']);
});

test('a string counts character by character, spaces included', () => {
  assert.deepEqual(mistake('s = "a b"', 's = "a  b"'), ['Expected `b` in `"a b"`, but found a space.', ' b"']);
  assert.equal(checkTranscription('s = "a b"', 's = "a b').state, 'typing');
  assert.equal(checkTranscription('s = """a\nb"""', 's = """a\n').state, 'typing');
});

test('a line that ends too soon, or does not end', () => {
  assert.deepEqual(mistake('a = 1\nb = 2', 'a =\n'), ['Expected `1` after `=`, but the line ended.', '=']);
  assert.deepEqual(mistake('a = 1\nb = 2', 'a = 1 b'), ['Expected the line to end after `1`, but found `b`.', 'b']);
  assert.deepEqual(mistake('a = 1\n', 'a = 1\nb'), ['The sample ends after `1`, but `b` follows.', 'b']);
});

test('indentation: too far, not far enough, and lining up with nothing', () => {
  const sample = 'if a:\n    b\n    c\nd\n';
  assert.deepEqual(mistake(sample, 'if a:\nb'), ['This line should be indented more than the line above.', 'b']);
  assert.deepEqual(mistake(sample, 'if a:\n    b\n    c\n    d'), ['This line should be indented less.', 'd']);
  assert.deepEqual(mistake(sample, 'if a:\n    b\n        c'), [
    'This line is indented too far: expected `c` further left.',
    '        ',
  ]);
  assert.deepEqual(mistake(sample, 'if a:\n    b\nc'), [
    'This line is not indented far enough: expected `c` further right.',
    'c',
  ]);
  assert.deepEqual(mistake(sample, 'if a:\n    b\n  c'), [
    'This line’s indentation does not line up with any line above it.',
    '  ',
  ]);
});

test('a line still being started does not count until code is on it', () => {
  assert.equal(checkTranscription('if a:\n    b\n', 'if a:\n    ').state, 'typing');
  assert.equal(checkTranscription('if a:\n    b\nc\n', 'if a:\n    b\n    ').state, 'typing');
});

test('only the first mistake, and okUntil stops before it', () => {
  const check = checkTranscription('a = 1\nb = 2\n', 'a = 1\nb = 3\nzzz');
  assert.equal(check.state, 'error');
  assert.equal(check.okUntil, 'a = 1\nb ='.length);
});

test('text after the end of the sample', () => {
  assert.deepEqual(mistake('', 'x'), ['The sample ends here, but `x` follows.', 'x']);
});

test('describeChar names what cannot be seen', () => {
  assert.equal(describeChar('\n'), 'a line break');
  assert.equal(describeChar(' '), 'a space');
  assert.equal(describeChar(undefined), 'the end of the program');
  assert.equal(describeChar('x'), '`x`');
});

/** The check of `typed`, written with `|` where the cursor is. */
function atCursor(sample: string, typed: string, language = languageOf('sketch.js')!) {
  return checkIn(language, sample, typed.replace('|', ''), typed.indexOf('|'));
}

const SKETCH = 'function setup() {\n  createCanvas(400, 400);\n  fill("red");\n}\n\nfunction draw() {}\n';

test('what an editor puts ahead of the cursor is not written yet', () => {
  for (const typed of [
    'function setup() {|}',
    'function setup() {\n  |\n}',
    'function setup() {\n  createCan|\n}',
    'function setup() {\n  createCanvas(|)\n}',
    'function setup() {\n  createCanvas(400, 400);\n  fill("|")\n}',
  ]) {
    const check = atCursor(SKETCH, typed);
    assert.deepEqual([check.state, check.mistake], ['typing', null], typed);
  }
  // What is ticked stops at the cursor: the `}` ahead of it is not typed yet.
  assert.equal(atCursor(SKETCH, 'function setup() {\n  |\n}').okUntil, 'function setup() {'.length);
});

test('a mistake before the cursor, or in code written past it, still counts', () => {
  const before = atCursor(SKETCH, 'function setup() {\n  createCanvax(|)\n}');
  assert.equal(before.mistake?.message, 'Expected `s` in `createCanvas`, but found `x`.');
  const ahead = atCursor(SKETCH, 'function setup() {|\n  createCanvas(400, 401);\n}');
  assert.equal(ahead.mistake?.message, 'Expected `0` in `400`, but found `1`.');
  const sameToken = atCursor(SKETCH, 'function setup() {\n  crea|teCanvax');
  assert.equal(sameToken.state, 'error');
  // Once the whole sample is before the cursor, nothing ahead is still to write.
  assert.equal(atCursor('x = 1', 'x = 1|}').state, 'error');
});

test('a finished program is done wherever the cursor is', () => {
  assert.equal(atCursor(SKETCH, `|${SKETCH}`).state, 'done');
  assert.equal(atCursor(SAMPLE, `def greet(|${SAMPLE.slice('def greet('.length)}`, python).state, 'done');
});
