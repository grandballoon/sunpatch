import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkTranscription } from './check';
import { highlightLines } from './highlight';
import { isSketch, languageOf, LANGUAGES, SAMPLE_EXTENSIONS, typingLanguageId } from './languages';
import { sampleDetail } from './samples';
import { AUTOCOMPLETE_ON, autocompleteSettings } from './typingAids';

const lang = (file: string) => languageOf(file)!;

test('a file’s language, by its extension', () => {
  assert.deepEqual(
    ['a.py', 'b.JS', 'c.ts', 'd.rs', 'e.go', 'f.lua', 'g.clj', 'h.ml', 'i.mjs'].map((f) => languageOf(f)?.id),
    ['python', 'javascript', 'typescript', 'rust', 'go', 'lua', 'clojure', 'ocaml', 'javascript'],
  );
  assert.equal(languageOf('notes.txt'), null);
  assert.equal(languageOf('.py'), null);
  assert.equal(new Set(SAMPLE_EXTENSIONS).size, SAMPLE_EXTENSIONS.length, 'no extension is two languages’');
});

test('how each language runs', () => {
  assert.deepEqual(lang('a.py').run('/w/a.py'), { kind: 'python', file: '/w/a.py' });
  assert.deepEqual(lang('a.go').run('/w/a.go'), { kind: 'process', command: 'go', args: ['run', '/w/a.go'] });
  assert.deepEqual(lang('a.lua').run('/w/a.lua'), { kind: 'process', command: 'lua', args: ['/w/a.lua'] });
  const rust = lang('a.rs').run('/w/a b.rs');
  assert.ok(rust.kind === 'shell' && rust.args[0] === '/w/a b.rs' && rust.script.includes('"$1"'));
  const ts = lang('a.ts').run('/w/a.ts');
  assert.ok(ts.kind === 'process' && ts.command === 'node' && ts.args.at(-1) === '/w/a.ts');
  assert.deepEqual(lang('s.js').run('/w/s.js'), { kind: 'javascript', file: '/w/s.js' }, 'decided with its folder');
});

test('a p5.js sketch defines setup or draw, or makes a p5', () => {
  assert.ok(isSketch('function setup() {\n  createCanvas(100, 100);\n}'));
  assert.ok(isSketch('new p5((p) => {});'));
  assert.ok(!isSketch('// function setup() is not here\nconst setup = 1;'));
});

test('package.json gives every language a transcription twin, with its typing aids off', () => {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  const { languages, grammars, configurationDefaults } = pkg.contributes;
  const shared = Object.entries(configurationDefaults).find(([key]) => key.split('][').length === LANGUAGES.length);
  assert.ok(shared, 'one set of defaults for them all');
  assert.equal((shared[1] as Record<string, unknown>)['editor.autoClosingBrackets'], 'never');
  for (const language of LANGUAGES) {
    const id = typingLanguageId(language);
    const contribution = languages.find((l: { id: string }) => l.id === id);
    assert.ok(contribution, `${id} is contributed`);
    assert.ok(existsSync(join(process.cwd(), contribution.configuration)), `${id}’s configuration exists`);
    const config = JSON.parse(readFileSync(join(process.cwd(), contribution.configuration), 'utf8'));
    assert.deepEqual(config.autoClosingPairs, [], `${id} closes nothing for the learner`);
    const grammar = grammars.find((g: { language: string }) => g.language === id);
    assert.ok(grammar && existsSync(join(process.cwd(), grammar.path)), `${id} has a grammar`);
    assert.ok(shared[0].includes(`[${id}]`), `${id} has the shared defaults`);
  }
});

test('Go: a line break counts where Go ends a statement, and a semicolon is not one', () => {
  const go = lang('a.go');
  const sample = 'x := 1\ny := f(a,\n\tb)\n';
  assert.equal(checkTranscription(go, sample, 'x := 1\ny := f(a, b)').state, 'done');
  assert.equal(checkTranscription(go, sample, 'x := 1\n\n\ny := f(\na,\nb)').state, 'done');
  assert.equal(checkTranscription(go, sample, 'x := 1 y').mistake?.message, 'Expected the line to end after `1`, but found `y`.');
  assert.equal(checkTranscription(go, sample, 'x := 1; y').mistake?.message, 'Expected the line to end after `1`, but found `;`.');
});

test('a language that reads no layout: line breaks and indentation are spacing', () => {
  const rust = lang('a.rs');
  const sample = 'fn main() {\n    println!("hi");\n}\n';
  assert.equal(checkTranscription(rust, sample, 'fn main(){println!("hi");}').state, 'done');
  assert.equal(checkTranscription(rust, sample, 'fn main()\n{\nprintln!(\n"hi"\n)\n;\n}').state, 'done');
  assert.equal(checkTranscription(rust, sample, 'fn main() { println!("hi") }').mistake?.message, 'Expected `;` after `)`, but found `}`.');
  assert.equal(checkTranscription(rust, sample, 'fnmain').mistake?.message, 'Expected a space after `fn`, but found `m`.');
});

test('the start of a comment waits to be seen', () => {
  const lua = lang('a.lua');
  assert.equal(checkTranscription(lua, 'x = 1\ny = 2', 'x = 1\n-').state, 'typing');
  assert.equal(checkTranscription(lua, 'x = 1\ny = 2', 'x = 1\n-- mine\ny = 2').state, 'done');
  assert.equal(checkTranscription(lua, 'x = 1', 'x = 1 -').state, 'done');
  assert.equal(checkTranscription(lua, 'x = 1\ny = 2', 'x = 1\n-y').state, 'error');
  assert.equal(checkTranscription(lang('a.ml'), 'let x = 1', 'let x = 1 (').state, 'done');
});

test('half-typed text that reads as other tokens than it will is still being typed', () => {
  assert.equal(checkTranscription(lang('a.rs'), "let c = 'a';", "let c = 'a").state, 'typing');
  assert.equal(checkTranscription(lang('a.rs'), 'for i in 1..n {}', 'for i in 1.').state, 'typing');
  assert.equal(checkTranscription(lang('a.ml'), "String.make 3 ' '", "String.make 3 ' ").state, 'typing');
  assert.equal(checkTranscription(lang('a.rs'), "let c = 'a';", "let c = 'b").state, 'error');
});

test('highlighting: each language’s words', () => {
  const kind = (file: string, src: string, text: string) =>
    highlightLines(lang(file), src).flat().find((s) => s.text === text)?.kind;
  assert.equal(kind('a.rs', 'fn main() { println!("x"); }', 'fn'), 'keyword');
  assert.equal(kind('a.rs', 'fn main() { println!("x"); }', 'main'), 'function');
  assert.equal(kind('a.rs', 'let v: Vec<Point> = f!();', 'Point'), 'class');
  assert.equal(kind('a.rs', 'let v = mine!();', 'mine'), 'function');
  assert.equal(kind('a.clj', '(defn greet [n] (str n :x))', 'greet'), 'function');
  assert.equal(kind('a.clj', '(defn greet [n] (str n :x))', ':x'), 'constant');
  assert.equal(kind('a.clj', '(defn greet [n] (ok n))', 'ok'), 'function');
  assert.equal(kind('a.go', 'func add(a int) int { return a }', 'add'), 'function');
  assert.equal(kind('a.lua', 'local t = nil -- c', '-- c'), 'comment');
  assert.equal(kind('a.js', 'function draw() { circle(mouseX, 1, 2); }', 'mouseX'), 'builtin');
  assert.equal(kind('a.ts', 'interface Point { x: number }', 'Point'), 'class');
});

test('a sample’s detail, from its first comment, in each language', () => {
  const detail = (file: string, text: string) => sampleDetail(lang(file), text);
  assert.equal(detail('a.rs', '//! A crate.\nfn main() {}'), 'A crate.');
  assert.equal(detail('a.rs', '/*\n * Boxed.\n */\nfn main() {}'), 'Boxed.');
  assert.equal(detail('a.go', '// Package main says hi.\npackage main'), 'Package main says hi.');
  assert.equal(detail('a.lua', '--[[ Long\nmore ]]\nprint(1)'), 'Long');
  assert.equal(detail('a.lua', '#!/usr/bin/env lua\n-- Hi.\n'), 'Hi.');
  assert.equal(detail('a.clj', ';; Counts.\n(println 1)'), 'Counts.');
  assert.equal(detail('a.ml', '(** Doc. *)\nlet x = 1'), 'Doc.');
  assert.equal(detail('a.js', 'createCanvas(1, 1);'), 'createCanvas(1, 1);');
  assert.equal(detail('a.js', '"use strict";\n// Not first.'), '"use strict";', 'a string is a docstring only in Python');
});

test('autocomplete, off, leaves the typing twins to their defaults, which have it off', () => {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  const defaults = Object.entries(pkg.contributes.configurationDefaults as Record<string, Record<string, unknown>>).find(
    ([key]) => key.split('][').length === LANGUAGES.length,
  )![1];
  for (const key of Object.keys(AUTOCOMPLETE_ON)) {
    assert.ok(key in defaults, `${key} is off by default`);
    assert.notDeepEqual(defaults[key], AUTOCOMPLETE_ON[key], `${key} is set to something else when on`);
  }
  assert.ok(!Object.keys(AUTOCOMPLETE_ON).some((key) => key.startsWith('editor.autoClosing')), 'brackets stay unclosed');
  assert.deepEqual(autocompleteSettings(true), AUTOCOMPLETE_ON);
  assert.ok(Object.values(autocompleteSettings(false)).every((v) => v === undefined));
  assert.equal(pkg.contributes.configuration.properties['transcribe.autocomplete'].default, false);
});
