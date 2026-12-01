import assert from 'node:assert/strict';
import { test } from 'node:test';

import { indexHtml, openProcessingSketch, parseOpenProcessingLink, tabPath } from './openprocessing';
import { addPin, findPin, pinOf, readPins } from './pins';
import { isSketch, linkUrl, parseLink, showsSketch, type Sketch } from './sketchbook';

// Shaped as the API documentation's own examples.
const details = {
  visualID: '1142958',
  title: 'Emojisweeper',
  createdOn: '2021-03-22 01:11:15',
  updatedOn: null,
  libraries: [{ libraryID: '2096', url: 'https://cdn.jsdelivr.net/npm/p5@v1.5.0/lib/addons/p5.sound.min.js' }],
  userID: '1',
  engineURL: 'https://cdn.jsdelivr.net/npm/p5@v1.3.0/lib/p5.js',
  mode: 'p5js',
};
const code = [
  { codeID: '17177645', orderID: '1', code: 'class Cell {}\n', title: 'Cell' },
  { codeID: '17177644', orderID: '0', code: 'function setup() {}\n', title: 'mySketch' },
];
const files = [{ name: 'example.png', size: '412041', url: 'https://openprocessing-usercontent.s3.amazonaws.com/files/example.png' }];

test('links to a sketch at OpenProcessing, in each form', () => {
  for (const link of [
    'https://openprocessing.org/sketch/1142958',
    'openprocessing.org/sketch/1142958/',
    'https://www.openprocessing.org/sketch/1142958/embed/',
    'http://www.openprocessing.org/visuals/?visualID=1142958',
  ]) {
    assert.equal(parseOpenProcessingLink(link), '1142958', link);
  }
  for (const link of ['https://openprocessing.org/user/1', 'https://openprocessing.org/sketch/abc', 'https://editor.p5js.org/p5/sketches/x', 'not a link']) {
    assert.equal(parseOpenProcessingLink(link), null, link);
  }
});

test('a link names its site, and goes back to where it points', () => {
  assert.deepEqual(parseLink('openprocessing.org/sketch/1142958'), { site: 'openprocessing', user: '', id: '1142958' });
  assert.deepEqual(parseLink('https://editor.p5js.org/p5/sketches/abc'), { site: 'editor', user: 'p5', id: 'abc' });
  assert.equal(linkUrl({ site: 'openprocessing', user: '', id: '1142958' }), 'https://openprocessing.org/sketch/1142958');
});

test('a p5.js sketch becomes the files the editor would have', () => {
  const sketch = openProcessingSketch('1142958', { details, code, files }) as Sketch;
  assert.equal(sketch.site, 'openprocessing');
  assert.equal(sketch.name, 'Emojisweeper');
  assert.equal(sketch.updatedAt, '2021-03-22 01:11:15');
  assert.deepEqual(
    sketch.files.map((f) => f.path),
    ['index.html', 'mySketch.js', 'Cell.js', 'example.png'],
  );
  assert.equal(
    sketch.files[0]!.content,
    indexHtml([details.engineURL, details.libraries[0]!.url], ['mySketch.js', 'Cell.js']),
  );
  assert.match(sketch.files[0]!.content, /<script src="mySketch.js"><\/script>\n {4}<script src="Cell.js"><\/script>\n {2}<\/body>/);
  assert.equal(sketch.files[3]!.url, files[0]!.url);
});

test('a tab names its own kind, or is JavaScript', () => {
  assert.equal(tabPath('mySketch'), 'mySketch.js');
  assert.equal(tabPath('shader.frag'), 'shader.frag');
  assert.equal(tabPath(''), 'mySketch.js');
});

test('only a p5.js sketch with code can be copied', () => {
  assert.deepEqual(openProcessingSketch('2', { details: { ...details, mode: 'processingjs' }, code, files }), {
    error: 'it is a processingjs sketch, and only p5.js sketches can be copied into the p5.js editor',
  });
  assert.deepEqual(openProcessingSketch('2', { details, code: [], files }), { error: 'it has no code' });
});

test('a sketch at OpenProcessing is the same sketch only on the same site', () => {
  const sketch = openProcessingSketch('1142958', { details, code, files }) as Sketch;
  assert.equal(isSketch({ site: 'openprocessing', user: '', id: '1142958' }, sketch), true);
  assert.equal(isSketch({ site: 'editor', user: '1', id: '1142958' }, sketch), false);
  assert.equal(showsSketch('https://openprocessing.org/sketch/1142958/', sketch), true);

  const pins = addPin([], pinOf(sketch, 'now'));
  assert.equal(findPin(pins, { site: 'openprocessing', user: '', id: '1142958' })?.name, 'Emojisweeper');
  assert.equal(findPin(pins, { site: 'editor', user: '1', id: '1142958' }), null);
});

test('a pin an older build kept is of the editor', () => {
  assert.deepEqual(readPins([{ user: 'p5', id: 'abc', name: 'Bounce' }]), [
    { site: 'editor', user: 'p5', id: 'abc', slug: null, name: 'Bounce', pinnedAt: '' },
  ]);
});
