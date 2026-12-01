import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareSketch, compareText } from './sketch-match';

const HTML = '<html>\n<body>\n  <h1>Hi</h1>\n</body>\n</html>\n';

/** The comparison of `typed`, written with `|` where the cursor is. */
const atCursor = (typed: string) => compareText(HTML, typed.replace('|', ''), typed.indexOf('|'));

test('text: what an editor puts ahead of the cursor is not written yet', () => {
  assert.equal(atCursor('<html>\n<body>\n  |\n</body>\n</html>').state, 'typing');
  assert.equal(atCursor('<html>\n<body>\n  <h1>|</h1>\n</body>\n</html>').state, 'typing');
  assert.equal(atCursor('<html>\n<body>|</body>').state, 'typing');
});

test('text: a mistake before the cursor, or in a line written past it, still counts', () => {
  assert.equal(atCursor('<html>\n<body>\n  <h2>|</h1>\n</body>').message, 'Line 3 should be `<h1>Hi</h1>`, but is `<h2></h1>`.');
  assert.equal(atCursor('<html>|\n<body>\n  <h1>Hx</h1>').message, 'Line 3 should be `<h1>Hi</h1>`, but is `<h1>Hx</h1>`.');
  assert.equal(atCursor(`|${HTML}`).state, 'done');
});

test('text: with no cursor, the end of the text is where it is typed', () => {
  assert.equal(compareText(HTML, '<html>\n<body>\n  \n</body>').state, 'error');
  assert.equal(compareText(HTML, '<html>\n<bo').state, 'typing');
});

test('a sketch reads the cursor only in the file it is in', () => {
  const file = (path: string, content: string) => ({ id: path, path, content, url: null });
  const target = [file('sketch.js', 'function setup() {\n  f();\n}\n'), file('index.html', HTML)];
  const typed = 'function setup() {\n  \n}';
  const copy = [file('sketch.js', typed), file('index.html', '<html>\n<body>\n  \n</body>')];
  const offset = 'function setup() {\n  '.length;
  const states = compareSketch(target, copy, { path: 'sketch.js', offset }).files.map((f) => f.state);
  assert.deepEqual(states, ['typing', 'error']);
});
