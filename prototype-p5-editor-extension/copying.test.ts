import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readCopying, type Copying } from './copying';

const sketch = {
  site: 'editor' as const,
  user: 'p5',
  id: 'abc',
  slug: null,
  name: 'Bounce',
  updatedAt: '2026-11-30',
  files: [
    { id: '1', path: 'sketch.js', content: 'function setup() {}', url: null },
    { id: '2', path: 'ball.png', content: '', url: 'https://assets.example/ball.png' },
  ],
};

test('what was copied reads back as it was kept', () => {
  const kept: Copying[] = [
    { kind: 'sketch', sketch, from: 'pinned' },
    { kind: 'sample', path: 'bounce.js' },
    { kind: 'paste', text: 'circle(1, 2, 3);' },
  ];
  for (const c of kept) assert.deepEqual(readCopying(JSON.parse(JSON.stringify(c))), c);
});

test('a sketch from OpenProcessing reads back as one', () => {
  const op = { ...sketch, site: 'openprocessing' as const, user: '1', id: '1142958' };
  assert.deepEqual(readCopying({ kind: 'sketch', sketch: op, from: 'pinned' }), { kind: 'sketch', sketch: op, from: 'pinned' });
});

test('anything else reads as nothing being copied', () => {
  for (const stored of [undefined, null, 'x', {}, { kind: 'sample' }, { kind: 'sketch', sketch: { ...sketch, files: [{ id: 1 }] } }]) {
    assert.equal(readCopying(stored), null);
  }
});

test('fields an older build left out get their defaults', () => {
  const { site: _site, slug: _slug, updatedAt: _updatedAt, ...older } = sketch;
  assert.deepEqual(readCopying({ kind: 'sketch', sketch: older }), { kind: 'sketch', sketch: { ...sketch, slug: null, updatedAt: '' }, from: '' });
});
