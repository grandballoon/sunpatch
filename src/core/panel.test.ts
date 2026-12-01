import assert from 'node:assert/strict';
import { test } from 'node:test';

import { panelState, panelUpdate, type PanelInput } from './panel';
import { languageOf } from './languages';
import { transcriptionView as viewIn } from './view';

const transcriptionView = (sample: string, typed: string) => viewIn(languageOf('x.py')!, sample, typed);

const samples = [{ path: 'samples/a.py', title: 'a.py', detail: 'A' }];
const current: NonNullable<PanelInput['current']> = {
  samplePath: 'samples/a.py',
  title: 'a.py',
  folder: 'samples',
  typingPath: 'transcriptions/a.py',
  view: transcriptionView('x = 1\n', 'x'),
};
const input = (fields: Partial<PanelInput>): PanelInput => ({
  hasWorkspace: true,
  samplesFolder: 'samples',
  samples,
  showPicker: false,
  folderSetup: null,
  typingFolder: 'transcriptions',
  queue: null,
  current: null,
  ...fields,
});

test('the picker, until a sample is chosen, and when asked for', () => {
  const picker = panelState(input({}));
  assert.equal(picker.mode, 'picker');
  assert.ok(picker.mode === 'picker' && picker.current === null && picker.empty === null);
  const asked = panelState(input({ current, showPicker: true }));
  assert.ok(asked.mode === 'picker');
  assert.deepEqual(asked.current, { path: 'samples/a.py', title: 'a.py' });
});

test('why the picker is empty', () => {
  assert.equal((panelState(input({ samples: [] })) as { empty: unknown }).empty, 'no-samples');
  assert.equal((panelState(input({ hasWorkspace: false, samples: [] })) as { empty: unknown }).empty, 'no-workspace');
});

test('the sample, and a sample that could not be read', () => {
  const shown = panelState(input({ current }));
  assert.ok(shown.mode === 'sample' && shown.body.kind === 'ready');
  assert.equal(shown.body.state, 'typing');
  assert.equal(shown.body.currentLine, 0);
  const failed = panelState(input({ current: { ...current, view: { error: 'gone' } } }));
  assert.ok(failed.mode === 'sample');
  assert.deepEqual(failed.body, { kind: 'failed', message: 'gone' });
});

test('the mistake’s line is not also ticked', () => {
  assert.deepEqual(transcriptionView('a = 1\nb = 2\n', 'a =\n').okLines, []);
});

test('while the same sample is typed, only its progress is sent', () => {
  const at = (typed: string) => panelState(input({ current: { ...current, view: transcriptionView('x = 1\ny = 2\n', typed) } }));
  const first = at('x');
  assert.deepEqual(panelUpdate(null, first), { type: 'state', state: first });
  assert.deepEqual(panelUpdate(first, at('x = 1\ny')), {
    type: 'progress',
    progress: {
      lineStates: ['done', 'current', 'note'],
      state: 'typing',
      message: '1 of 2 lines typed · no mistakes so far',
      progress: 5 / 8, // x = 1 ⏎ y of x = 1 ⏎ y = 2 ⏎
      currentLine: 1,
    },
  });
});

test('a new sample, a changed sample, or the picker is a whole state', () => {
  const view = transcriptionView('x = 1\n', 'x');
  const shown = panelState(input({ current: { ...current, view } }));
  const other = panelState(input({ current: { ...current, title: 'b.py', view } }));
  const edited = panelState(input({ current: { ...current, view: transcriptionView('x = 2\n', 'x') } }));
  const picker = panelState(input({ current, showPicker: true }));
  for (const next of [other, edited, picker]) assert.equal(panelUpdate(shown, next).type, 'state');
  assert.equal(panelUpdate(picker, shown).type, 'state');
});
