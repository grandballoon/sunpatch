import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { codeTokens } from '../tokens';
import { pythonTokens } from './python';

const python = { tokens: pythonTokens, lineBreaks: true, commentOpeners: ['#'] };

const kinds = (src: string) => pythonTokens(src).map((t) => [t.kind, t.text]);

test('names, numbers, strings, operators and comments', () => {
  assert.deepEqual(kinds('x = 1_000.5e3 + 0x1F  # hi\ny **= 2j'), [
    ['name', 'x'], ['op', '='], ['number', '1_000.5e3'], ['op', '+'], ['number', '0x1F'], ['comment', '# hi'],
    ['newline', '\n'],
    ['name', 'y'], ['op', '**='], ['number', '2j'],
  ]);
});

test('string prefixes, triple quotes and escapes', () => {
  assert.deepEqual(kinds(`rb'a\\'b' """x\n"y"\n""" f"{n}"`), [
    ['string', `rb'a\\'b'`], ['string', '"""x\n"y"\n"""'], ['string', 'f"{n}"'],
  ]);
  assert.deepEqual(kinds('bar"x"'), [['name', 'bar'], ['string', '"x"']]);
});

test('an f-string can hold strings quoted the same way, and nested fields', () => {
  assert.deepEqual(kinds(`f"{d["k"]:>{w}} {{x}}" + 1`), [
    ['string', `f"{d["k"]:>{w}} {{x}}"`], ['op', '+'], ['number', '1'],
  ]);
});

test('unclosed strings stop where Python would', () => {
  assert.deepEqual(kinds('"abc\nx'), [['string', '"abc'], ['newline', '\n'], ['name', 'x']]);
  assert.deepEqual(kinds('"""abc\nx'), [['string', '"""abc\nx']]);
  assert.deepEqual(kinds('f"{x\ny'), [['string', 'f"{x'], ['newline', '\n'], ['name', 'y']]);
});

test('indents and dedents, by level, with no dedents at the end', () => {
  const src = 'if a:\n    if b:\n        c\nd\n    \n';
  assert.deepEqual(kinds(src), [
    ['name', 'if'], ['name', 'a'], ['op', ':'], ['newline', '\n'],
    ['indent', '    '], ['name', 'if'], ['name', 'b'], ['op', ':'], ['newline', '\n'],
    ['indent', '        '], ['name', 'c'], ['newline', '\n'],
    ['dedent', ''], ['dedent', ''], ['name', 'd'], ['newline', '\n'],
  ]);
  assert.deepEqual(kinds('if a:\n    b').map(([k]) => k), ['name', 'name', 'op', 'newline', 'indent', 'name']);
});

test('blank lines, comment lines, brackets and backslashes make no layout', () => {
  const src = 'f(1,\n  2)\n\n  # note\nx = 1 + \\\n    2\ny';
  assert.deepEqual(
    kinds(src).filter(([k]) => k !== 'comment'),
    [
      ['name', 'f'], ['op', '('], ['number', '1'], ['op', ','], ['number', '2'], ['op', ')'], ['newline', '\n'],
      ['name', 'x'], ['op', '='], ['number', '1'], ['op', '+'], ['number', '2'], ['newline', '\n'],
      ['name', 'y'],
    ],
  );
});

test('a dedent to a column no line above sits at', () => {
  assert.deepEqual(kinds('if a:\n    b\n  c').slice(-2), [['badindent', '  '], ['name', 'c']]);
});

test('tabs indent to the next multiple of eight', () => {
  assert.deepEqual(kinds('if a:\n\tb\n        c').map(([k]) => k), ['name', 'name', 'op', 'newline', 'indent', 'name', 'newline', 'name']);
});

test('offsets point into the text, and codeTokens drops comments', () => {
  const src = 'def f(x):\n    return x  # same\n';
  for (const t of pythonTokens(src)) assert.equal(src.slice(t.start, t.end), t.text);
  assert.deepEqual(codeTokens(python, '# a\nb').map((t) => t.text), ['b']);
});

test('unicode names and unknown characters', () => {
  assert.deepEqual(kinds('café = $'), [['name', 'café'], ['op', '='], ['op', '$']]);
});

/* Python's own tokenizer is the reference. For a few files of Python's
   standard library, and the samples, the tokens must be the same as
   Python's, f-strings taken whole, and with no dedents at the end. */
function pythonsTokens(path: string): [string, string][] {
  const script = `
import sys, tokenize, json
out, depth, start = [], 0, None
src = open(sys.argv[1], encoding='utf-8').read()
lines = src.splitlines(keepends=True)
offsets = [0]
for l in lines: offsets.append(offsets[-1] + len(l))
at = lambda p: offsets[p[0] - 1] + p[1]
with open(sys.argv[1], 'rb') as f:
    for t in tokenize.tokenize(f.readline):
        name = tokenize.tok_name[t.exact_type if t.type == tokenize.OP else t.type]
        if t.type == getattr(tokenize, 'FSTRING_START', -1):
            if depth == 0: start = at(t.start)
            depth += 1; continue
        if t.type == getattr(tokenize, 'FSTRING_END', -1):
            depth -= 1
            if depth == 0: out.append(['string', src[start:at(t.end)]])
            continue
        if depth: continue
        kind = {'NAME': 'name', 'NUMBER': 'number', 'STRING': 'string', 'NEWLINE': 'newline',
                'INDENT': 'indent', 'DEDENT': 'dedent'}.get(tokenize.tok_name[t.type], 'op' if t.type == tokenize.OP else None)
        if kind: out.append([kind, t.string if kind in ('name', 'number', 'string', 'op') else ''])
while out and out[-1][0] in ('dedent', 'newline'): out.pop()
print(json.dumps(out))
`;
  return JSON.parse(execFileSync('python3', ['-I', '-c', script, path], { encoding: 'utf8', maxBuffer: 64 << 20 }));
}

function ourTokens(src: string): [string, string][] {
  const out = codeTokens(python, src).map((t): [string, string] => [
    t.kind,
    t.kind === 'newline' || t.kind === 'indent' || t.kind === 'dedent' ? '' : t.text,
  ]);
  while (out.length && out[out.length - 1]![0] === 'newline') out.pop();
  return out;
}

const hasPython = (() => {
  try {
    execFileSync('python3', ['-I', '-c', 'import sys; assert sys.version_info >= (3, 12)']);
    return true;
  } catch {
    return false;
  }
})();

test('the same tokens as Python’s own tokenizer', { skip: !hasPython && 'needs python3 ≥ 3.12' }, () => {
  const modules = ['textwrap', 'json.decoder', 'string', 'dataclasses', 'argparse', 'pathlib._local', 'calendar'];
  const paths = execFileSync(
    'python3',
    ['-I', '-c', `import importlib,sys\nfor m in sys.argv[1:]:\n  try: print(importlib.import_module(m).__file__)\n  except ImportError: pass`, ...modules],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n');
  const samples = join(process.cwd(), '..', 'samples', 'python');
  for (const name of ['01_greeting.py', '02_counting.py', '03_functions.py', '04_classes.py', '05_word_count.py']) {
    paths.push(join(samples, name));
  }
  assert.ok(paths.length >= 8);
  for (const path of paths) {
    const src = readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');
    assert.deepEqual(ourTokens(src), pythonsTokens(path), path);
  }
});
