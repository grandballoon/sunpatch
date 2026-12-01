import assert from 'node:assert/strict';
import { test } from 'node:test';

import { languageOf } from './languages';
import { misplaced, relativeTo, sampleDetail as detailIn, sampleGroups, searchSamples, typingPath, type Sample } from './samples';

const sampleDetail = (text: string) => detailIn(languageOf('x.py')!, text);

const sample = (path: string, detail = ''): Sample => ({ path, title: path.split('/').pop()!, detail });

test('a sample’s detail: its docstring, its first comment, or its first line', () => {
  assert.equal(sampleDetail('#!/usr/bin/env python3\n# -*- coding: utf-8 -*-\n# Counts things.\nx = 1'), 'Counts things.');
  assert.equal(sampleDetail('"""Converts temperatures."""\n'), 'Converts temperatures.');
  assert.equal(sampleDetail('"""\nA longer one.\n\nMore.\n"""'), 'A longer one.');
  assert.equal(sampleDetail('\nprint("hi")\n'), 'print("hi")');
  assert.equal(sampleDetail(''), '');
});

test('groups by folder, the top first, in natural name order', () => {
  const groups = sampleGroups(
    [sample('samples/b/x.py'), sample('samples/10_a.py'), sample('samples/2_a.py'), sample('samples/a/y.py')],
    'samples',
  );
  assert.deepEqual(
    groups.map((g) => [g.folder, g.samples.map((s) => s.path)]),
    [
      ['', ['samples/2_a.py', 'samples/10_a.py']],
      ['a', ['samples/a/y.py']],
      ['b', ['samples/b/x.py']],
    ],
  );
});

test('search matches every word, in the title, detail or folder', () => {
  const groups = sampleGroups([sample('s/loops/count.py', 'Count to ten'), sample('s/greet.py', 'Say hello')], 's');
  assert.deepEqual(searchSamples(groups, 'loops TEN').flatMap((g) => g.samples.map((s) => s.path)), ['s/loops/count.py']);
  assert.deepEqual(searchSamples(groups, 'hello ten'), []);
  assert.equal(searchSamples(groups, '  '), groups);
});

test('where each sample is typed', () => {
  const folders = { samples: 'samples', typing: 'transcriptions' };
  assert.equal(typingPath({ path: 'samples/a/x.py', name: 'x.py' }, folders), 'transcriptions/a/x.py');
  assert.equal(typingPath({ path: 'lib/y.py', name: 'y.py' }, folders), 'transcriptions/lib/y.py');
  assert.equal(typingPath({ path: null, name: 'z.py' }, folders), 'transcriptions/z.py');
  assert.equal(typingPath({ path: 'transcriptions/x.py', name: 'x.py' }, folders), null);
  assert.equal(typingPath({ path: 'samples/x.py', name: 'x.py' }, { samples: './samples/', typing: 'out/' }), 'out/x.py');
});

test('relativeTo', () => {
  assert.equal(relativeTo('samples', 'samples/a.py'), 'a.py');
  assert.equal(relativeTo('samples', 'samplesx/a.py'), null);
  assert.equal(relativeTo('', 'a.py'), 'a.py');
});

test('a sample picked in the typing folder: transcribe its sample, or move it there', () => {
  const folders = { samples: 'samples', typing: 'transcriptions' };
  const stray = misplaced('transcriptions/p5js/noc/noc_6.1', folders, false);
  assert.deepEqual(stray, {
    message: 'noc_6.1 is in transcriptions/, where your typing goes, so it would be typed over itself. Samples go in samples/.',
    action: { kind: 'move', label: 'Move to samples/p5js/noc/', home: 'samples/p5js/noc/noc_6.1' },
  });
  assert.deepEqual(misplaced('transcriptions/a/x.py', folders, true), {
    message: 'x.py is your typed copy of samples/a/x.py: transcriptions/ is where your typing goes. Transcribe the sample instead?',
    action: { kind: 'open', label: 'Transcribe samples/a/x.py', home: 'samples/a/x.py' },
  });
  assert.equal(misplaced('transcriptions', folders, true).action, null, 'the typing folder itself');
  assert.equal(misplaced('out/x.py', { samples: 'out/samples', typing: 'out' }, false).action, null, 'samples inside it');
  assert.equal(misplaced('out/x.py', { samples: '', typing: 'out' }, false).action?.label, 'Move to the workspace');
  assert.equal(misplaced('x.py', { samples: 'samples', typing: '' }, false).message, 'x.py is in the workspace, where your typing goes, so it would be typed over itself. Samples go in samples/.');
});
