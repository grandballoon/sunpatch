import assert from 'node:assert/strict';
import { test } from 'node:test';

import { panelState, panelUpdate, type PanelInput } from './panel';
import { languageOf } from './languages';
import {
  folderOrder,
  initiallyTicked,
  queuePlace,
  queueStep,
  startFolder,
  typedState,
  type FolderEntry,
  type Queue,
} from './queue';
import { transcriptionView } from './view';

const entries: FolderEntry[] = [
  { path: 'index.html', program: false, typed: 'none' },
  { path: 'ball.js', program: true, typed: 'done' },
  { path: 'sketch.js', program: true, typed: 'started' },
  { path: 'wall.js', program: true, typed: 'none' },
  { path: 'style.css', program: false, typed: 'done' },
  { path: 'lib/extra.js', program: true, typed: 'none' },
];

test('a folder’s files: its own first, then each subfolder’s, in natural order', () => {
  assert.deepEqual(folderOrder(['b/x.js', 'sketch10.js', 'a/z/y.js', 'sketch2.js', 'a/c.js', 'Ball.js']), [
    'Ball.js',
    'sketch2.js',
    'sketch10.js',
    'a/c.js',
    'a/z/y.js',
    'b/x.js',
  ]);
});

test('how far a copy has got', () => {
  assert.equal(typedState(false, 'empty'), 'none');
  assert.equal(typedState(true, 'empty'), 'none');
  assert.equal(typedState(true, 'error'), 'started');
  assert.equal(typedState(true, 'typing'), 'started');
  assert.equal(typedState(true, 'done'), 'done');
});

test('which start ticked: every program, or the queue already made for the folder', () => {
  assert.deepEqual([...initiallyTicked(entries, 'samples/balls', null)], ['ball.js', 'sketch.js', 'wall.js', 'lib/extra.js']);
  const queue: Queue = { folder: 'samples/balls', files: ['samples/balls/sketch.js', 'samples/balls/lib/extra.js'] };
  assert.deepEqual([...initiallyTicked(entries, 'samples/balls', queue)], ['sketch.js', 'lib/extra.js']);
  assert.equal(initiallyTicked(entries, 'samples/other', queue).size, 4, 'another folder’s queue');
});

test('starting a folder: copy what is not ticked and not there, queue what is, open the first not typed', () => {
  const start = startFolder('samples/balls', entries, new Set(['ball.js', 'sketch.js', 'index.html']));
  assert.deepEqual(start, {
    copy: ['samples/balls/index.html', 'samples/balls/wall.js', 'samples/balls/lib/extra.js'],
    kept: ['style.css'],
    queue: { folder: 'samples/balls', files: ['samples/balls/ball.js', 'samples/balls/sketch.js'] },
    first: 'samples/balls/sketch.js',
  });
  assert.deepEqual(startFolder('samples/balls', entries, new Set(['ball.js'])).first, 'samples/balls/ball.js', 'all typed: the first');
  const copyAll = startFolder('samples/balls', entries, new Set());
  assert.equal(copyAll.queue, null);
  assert.equal(copyAll.first, null);
  assert.deepEqual(copyAll.kept, ['ball.js', 'sketch.js', 'style.css'], 'a copy already begun is not written over');
});

test('stepping through the queue', () => {
  const queue: Queue = { folder: 'f', files: ['f/a.js', 'f/b.js', 'f/c.js'] };
  assert.equal(queueStep(queue, 'f/a.js', 1), 'f/b.js');
  assert.equal(queueStep(queue, 'f/c.js', 1), null);
  assert.equal(queueStep(queue, 'f/a.js', -1), null);
  assert.equal(queueStep(queue, 'other.py', 1), 'f/a.js', 'from outside it, into it');
  assert.equal(queueStep(queue, null, -1), 'f/c.js');
  assert.equal(queueStep(null, 'f/a.js', 1), null);
  assert.deepEqual(queuePlace(queue, 'f/b.js'), { position: 2, total: 3, folder: 'f', previous: 'f/a.js', next: 'f/c.js' });
  assert.equal(queuePlace(queue, 'other.py'), null);
});

const input = (fields: Partial<PanelInput>): PanelInput => ({
  hasWorkspace: true,
  samplesFolder: 'samples',
  samples: [],
  showPicker: false,
  folderSetup: null,
  typingFolder: 'transcriptions',
  queue: null,
  current: null,
  ...fields,
});

test('the sidebar: a folder’s list to tick, and where the sample is in the queue', () => {
  const setup = { folder: 'samples/balls', entries, ticked: new Set(['ball.js', 'index.html']) };
  const folder = panelState(input({ folderSetup: setup }));
  assert.ok(folder.mode === 'folder');
  assert.deepEqual(
    folder.entries.map((e) => [e.path, e.ticked]),
    entries.map((e) => [e.path, e.path === 'ball.js']),
    'only a program can be ticked',
  );
  assert.equal(folder.hasSample, false);

  const current = {
    samplePath: 'samples/balls/ball.js',
    title: 'ball.js',
    folder: 'samples/balls',
    typingPath: 'transcriptions/balls/ball.js',
    view: transcriptionView(languageOf('a.js')!, 'class Ball {}', 'class'),
  };
  const queue: Queue = { folder: 'samples/balls', files: ['samples/balls/ball.js', 'samples/balls/sketch.js'] };
  const sample = panelState(input({ current, queue }));
  assert.ok(sample.mode === 'sample');
  assert.deepEqual(sample.queue, { position: 1, total: 2, folder: 'samples/balls', previous: null, next: 'samples/balls/sketch.js' });
  assert.equal(panelState(input({ current, queue, folderSetup: setup })).mode, 'folder', 'the list, while it is open');

  // The queue changing is a whole state, not progress.
  const shorter = panelState(input({ current, queue: { ...queue, files: [queue.files[0]!] } }));
  assert.equal(panelUpdate(sample, shorter).type, 'state');
  assert.equal(panelUpdate(sample, panelState(input({ current, queue }))).type, 'progress');
});
