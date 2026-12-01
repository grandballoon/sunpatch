import assert from 'node:assert/strict';
import { test } from 'node:test';

import { javascriptPlan, sketchDocument, sketchPage, type SketchDocument, type SketchScript } from './sketch';

const SKETCH = 'function setup() {\n  createCanvas(100, 100);\n}\n';
const SKETCH_2 = 'function draw() {\n  circle(1, 2, 3);\n}\n';
const HELPER = 'class Ball {\n  constructor() {}\n}\n';

/** A script, typed through unless said otherwise. */
const script = (name: string, sample: string, typed: string | null = sample): SketchScript => ({ name, sample, typed });

/** The scripts a document loads, each as its name, the p5.js it loads, or its address. */
function loads(document: SketchDocument | null): string[] | null {
  return (
    document?.scripts.map((s) => (s.kind === 'code' ? s.name : s.kind === 'p5' ? `p5 ${s.major}` : `src ${s.src}`)) ??
    null
  );
}

const textOf = (document: SketchDocument | null, name: string): string | undefined => {
  const found = document?.scripts.find((s) => s.kind === 'code' && s.name === name);
  return found?.kind === 'code' ? found.text : undefined;
};

test('one sketch, alone or among others, runs by itself', () => {
  const folder = { html: null, scripts: [script('a.js', SKETCH), script('b.js', SKETCH_2)] };
  assert.deepEqual(loads(sketchDocument(folder, 'a.js')), ['p5 2', 'a.js']);
  assert.deepEqual(loads(sketchDocument(folder, 'b.js')), ['p5 2', 'b.js']);
});

test('the scripts beside a sketch load first, by name; running one of them runs the sketch', () => {
  const folder = {
    html: null,
    scripts: [script('sketch.js', SKETCH), script('particle.js', HELPER), script('ball.js', HELPER)],
  };
  assert.deepEqual(loads(sketchDocument(folder, 'sketch.js')), ['p5 2', 'ball.js', 'particle.js', 'sketch.js']);
  assert.deepEqual(loads(sketchDocument(folder, 'ball.js')), ['p5 2', 'ball.js', 'particle.js', 'sketch.js']);
});

test('each script runs as the learner has typed it; one not typed yet does not run, and is named', () => {
  const folder = {
    html: null,
    scripts: [
      script('sketch.js', SKETCH, 'function setup() {'),
      script('ball.js', HELPER, 'class Ball{constructor(){}}'),
      script('wall.js', HELPER, 'class Wa'),
      script('wind.js', HELPER, null),
      script('rain.js', HELPER, '\n  \n'),
    ],
  };
  const document = sketchDocument(folder, 'sketch.js');
  assert.deepEqual(loads(document), ['p5 2', 'ball.js', 'wall.js', 'sketch.js']);
  assert.equal(textOf(document, 'sketch.js'), 'function setup() {');
  assert.equal(textOf(document, 'ball.js'), 'class Ball{constructor(){}}');
  assert.equal(textOf(document, 'wall.js'), 'class Wa', 'half typed: as it is, not the sample’s');
  assert.deepEqual(document?.untyped, ['rain.js', 'wind.js'], 'no copy, or nothing in it');
});

test('an index.html’s scripts not typed yet are left out, in its order', () => {
  const html = '<script src="https://cdn.jsdelivr.net/npm/p5@2/lib/p5.min.js"></script><script src="ball.js"></script><script src="sketch.js"></script>';
  const folder = { html, scripts: [script('sketch.js', SKETCH, null), script('ball.js', HELPER, 'class B')] };
  const document = sketchDocument(folder, 'ball.js');
  assert.deepEqual(loads(document), ['p5 2', 'ball.js']);
  assert.deepEqual(document?.untyped, ['sketch.js']);
});

test('not a sketch: a program for Node', () => {
  assert.deepEqual(javascriptPlan({ html: null, scripts: [script('a.js', 'console.log(1)')] }, '/t/a.js', 'a.js'), {
    kind: 'process',
    command: 'node',
    args: ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--disable-warning=ExperimentalWarning', '/t/a.js'],
  });
  const two = { html: null, scripts: [script('a.js', SKETCH), script('b.js', SKETCH_2), script('h.js', HELPER)] };
  assert.equal(javascriptPlan(two, '/t/h.js', 'h.js').kind, 'process', 'a helper beside two sketches: which?');
  const plan = javascriptPlan(two, '/t/a.js', 'a.js');
  assert.ok(plan.kind === 'sketch' && plan.title === 'a.js');
});

test('a sketch made a sketch by its typing, before its sample is read', () => {
  assert.deepEqual(loads(sketchDocument({ html: null, scripts: [script('a.js', '', SKETCH)] }, 'a.js')), ['p5 2', 'a.js']);
});

const EXAMPLE = `<!DOCTYPE html>
<html lang="en">
  <head>
    <script src="https://cdn.jsdelivr.net/npm/p5@1.11.1/lib/p5.js"></script>
    <script src='https://cdn.jsdelivr.net/npm/p5@1.11.1/lib/addons/p5.sound.min.js'></script>
    <link rel="stylesheet" type="text/css" href="style.css">
    <link rel="icon" href="favicon.ico">
    <style>canvas { border: 1px solid; }</style>
    <meta charset="utf-8" />
  </head>
  <body>
    <!-- <script src="old.js"></script> -->
    <main></main>
    <p>Click to add a ball.</p>
    <script src="libraries/p5.collide2d.js"></script>
    <script src="./ball.js?v=2"></script>
    <script src="sketch.js" type="module"></script>
    <script>console.log('ready');</script>
  </body>
</html>
`;

test('an index.html: its scripts in its order, p5.js of its version, its styles and its page', () => {
  const folder = { html: EXAMPLE, scripts: [script('sketch.js', SKETCH), script('ball.js', HELPER), script('unused.js', HELPER)] };
  const document = sketchDocument(folder, 'ball.js')!;
  assert.deepEqual(loads(document), [
    'p5 1',
    'src https://cdn.jsdelivr.net/npm/p5@1.11.1/lib/addons/p5.sound.min.js',
    'src libraries/p5.collide2d.js',
    'ball.js',
    'sketch.js',
    'index.html',
  ]);
  assert.deepEqual(
    document.scripts.map((s) => s.kind !== 'p5' && s.module),
    [false, false, false, false, true, false],
  );
  assert.equal(document.head, '<link rel="stylesheet" type="text/css" href="style.css">\n<style>canvas { border: 1px solid; }</style>');
  assert.equal(document.body, '<main></main>\n    <p>Click to add a ball.</p>');
});

test('which p5.js an index.html loads', () => {
  const major = (src: string) => loads(sketchDocument({ html: `<script src="${src}"></script>`, scripts: [] }, 'x.js'))![0];
  assert.equal(major('https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.9.0/p5.min.js'), 'p5 1');
  assert.equal(major('https://cdn.jsdelivr.net/npm/p5@2.0.3/lib/p5.min.js'), 'p5 2');
  assert.equal(major('https://cdn.jsdelivr.net/npm/p5/lib/p5.js'), 'p5 2', 'the latest');
  assert.equal(major('//unpkg.com/p5@1/lib/p5.min.js'), 'p5 1');
  assert.equal(major('libraries/p5.min.js'), 'src libraries/p5.min.js', 'the example’s own copy');
});

test('an index.html that loads no p5.js is not the sketch’s page', () => {
  const folder = { html: '<script src="ball.js"></script>', scripts: [script('sketch.js', SKETCH), script('ball.js', HELPER)] };
  assert.deepEqual(loads(sketchDocument(folder, 'sketch.js')), ['p5 2', 'ball.js', 'sketch.js']);
});

test('the page: each script put in it safely, and an error’s line given as its file’s', () => {
  const page = sketchPage({
    title: 'a&b.js',
    document: {
      head: '<link rel="stylesheet" href="style.css">',
      body: '<main></main>',
      scripts: [
        { kind: 'p5', major: 1 },
        { kind: 'src', src: 'lib/x.js?a=1&amp;b="2"', module: false },
        { kind: 'code', name: 'ball.js', text: 'const s = "</script>";\nclass Ball {}', module: false },
        { kind: 'code', name: 'sketch.js', text: 'function setup() {}\n', module: true },
      ],
      untyped: ['<wind>.js', 'rain.js'],
    },
    p5: { 1: 'https://x/p5-v1.min.js', 2: 'https://x/p5.min.js' },
    base: 'https://x/folder/',
    cspSource: 'https://x',
    nonce: 'n0nce',
  });
  assert.ok(page.includes('<title>a&amp;b.js</title>'));
  assert.ok(page.includes('<script src="https://x/p5-v1.min.js"></script>'));
  assert.ok(page.includes('<script src="lib/x.js?a=1&amp;b=&quot;2&quot;"></script>'));
  assert.ok(page.includes('<script nonce="n0nce" type="module">\nfunction setup() {}\n</script>'));
  assert.ok(page.includes('const s = "<\\/script>";'));
  assert.ok(page.includes("script-src 'nonce-n0nce' 'unsafe-eval' https://x https:"));
  assert.ok(page.indexOf('<link rel="stylesheet" href="style.css">') < page.indexOf('</head>'));
  assert.ok(page.indexOf('<main></main>') < page.indexOf('<pre id="log"'));
  assert.ok(page.includes('<pre id="log" aria-live="polite"><div class="warn">Not typed yet, so not run: &lt;wind&gt;.js, rain.js</div></pre>'));

  const lines = page.split('\n');
  const table = JSON.parse(/const scripts = (\[.*\]);/.exec(page)![1]!);
  assert.deepEqual(table, [
    { name: 'ball.js', first: lines.indexOf('const s = "<\\/script>";') + 1, last: lines.indexOf('class Ball {}') + 1 },
    { name: 'sketch.js', first: lines.indexOf('function setup() {}') + 1, last: lines.indexOf('function setup() {}') + 1 },
  ]);
});
