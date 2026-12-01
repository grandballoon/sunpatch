import assert from 'node:assert/strict';
import { test } from 'node:test';

import { highlightLines } from './highlight';
import { languageOf } from './languages';
import { normalizeLineBreaks, posAt, transcriptionView as viewIn } from './view';

const python = languageOf('x.py')!;
const transcriptionView = (sample: string, typed: string) => viewIn(python, sample, typed);

const SAMPLE = '# greet\nname = "Ada"\n\nif name:\n    print(name)\n';

test('the sample’s lines: done, current, todo, and notes with no code', () => {
  const view = transcriptionView(SAMPLE, 'name = "Ada"\nif na');
  assert.deepEqual(
    view.lines.map((l) => l.state),
    ['note', 'done', 'note', 'current', 'todo', 'note'],
  );
  assert.equal(view.currentLine, 3);
  assert.equal(view.message, '1 of 3 lines typed · no mistakes so far');
  assert.equal(view.summary, '1/3 lines');
  assert.deepEqual(view.okLines, [0]);
});

test('a mistake, as lines and columns of the typed text', () => {
  const view = transcriptionView(SAMPLE, 'name = "Ada"\nif nane');
  assert.equal(view.state, 'error');
  assert.deepEqual(view.mistake, {
    start: { line: 1, ch: 5 },
    end: { line: 1, ch: 7 },
    message: 'Expected `m` in `name`, but found `n`.',
  });
  assert.equal(view.summary, 'Mistake');
});

test('done, and Windows line breaks', () => {
  const view = transcriptionView(SAMPLE.replace(/\n/g, '\r\n'), 'name="Ada"\r\nif name:\r\n  print(name)');
  assert.equal(view.state, 'done');
  assert.equal(view.progress, 1);
  assert.equal(view.currentLine, null);
  assert.deepEqual(view.okLines, [0, 1, 2]);
  assert.equal(view.message, 'It matches the sample. Run it!');
});

test('posAt and normalizeLineBreaks', () => {
  assert.deepEqual(posAt('ab\ncd', 4), { line: 1, ch: 1 });
  assert.equal(normalizeLineBreaks('a\r\nb\rc'), 'a\nb\nc');
});

test('highlighting splits strings over lines and keeps every character', () => {
  const src = 'def f(x):\n    s = """a\nb"""  # c\n    return print(x, True)';
  const lines = highlightLines(python, src);
  assert.deepEqual(
    lines.map((segments) => segments.map((s) => s.text).join('')),
    src.split('\n'),
  );
  const kindOf = (text: string) => lines.flat().find((s) => s.text === text)?.kind;
  assert.equal(kindOf('def'), 'keyword');
  assert.equal(kindOf('f'), 'function');
  assert.equal(kindOf('"""a'), 'string');
  assert.equal(kindOf('b"""'), 'string');
  assert.equal(kindOf('# c'), 'comment');
  assert.equal(kindOf('print'), 'builtin');
  assert.equal(kindOf('True'), 'constant');
});

/* Every keystroke checks the whole file, so the check must stay close to
   linear. Counting lines from the start for every token once made a 6,000
   line file take seconds; it now takes tens of milliseconds. The bound is
   loose so a slow machine never fails it, and tight enough to catch that. */
test('a long sample checks in well under a keystroke', () => {
  const block = 'def f(x):\n    """Doc."""\n    if x > 1:\n        return f(x - 1) + x  # sum\n    return x\n\n\n';
  const sample = block.repeat(900); // 6,300 lines
  const typed = sample.slice(0, sample.length / 2);
  transcriptionView(sample, typed);
  const times = [0, 1, 2].map(() => {
    const start = performance.now();
    transcriptionView(sample, typed + 'x');
    return performance.now() - start;
  });
  const median = times.sort((a, b) => a - b)[1]!;
  assert.ok(median < 500, `took ${median.toFixed(0)} ms`);
});

test('the cursor counts in the typed text’s own line breaks', () => {
  const js = languageOf('sketch.js')!;
  const typed = 'function f() {\r\n  \r\n}';
  const cursor = 'function f() {\r\n  '.length;
  const view = viewIn(js, 'function f() {\n  g();\n}\n', typed, cursor);
  assert.deepEqual([view.state, view.mistake], ['typing', null]);
});
