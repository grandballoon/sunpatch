import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Token } from '../tokens';
import { clojureTokens } from './clojure';
import { goTokens } from './go';
import { javascriptTokens } from './javascript';
import { luaTokens } from './lua';
import { ocamlTokens } from './ocaml';
import { rustTokens } from './rust';

const kinds = (lex: (src: string) => Token[], src: string) => lex(src).map((t) => [t.kind, t.text]);
const texts = (lex: (src: string) => Token[], src: string) =>
  lex(src)
    .filter((t) => t.kind !== 'comment')
    .map((t) => t.text);

test('every lexer: offsets point into the text, and nothing is lost but spacing', () => {
  const lexers = [luaTokens, javascriptTokens, rustTokens, goTokens, ocamlTokens, clojureTokens];
  const src = 'a = "b c" -- d\n(* e *) // f\n; g\n{ h: [1, 2.5] }\n\'i\' `j` #{k}';
  for (const lex of lexers) {
    let at = 0;
    for (const t of lex(src)) {
      assert.equal(src.slice(t.start, t.end), t.text);
      assert.ok(t.start >= at, `${lex.name}: ${t.text} overlaps`);
      if (t.kind !== 'newline') assert.match(src.slice(at, t.start), /^[\s,]*$/, `${lex.name}: lost before ${t.text}`);
      at = Math.max(at, t.end);
    }
    assert.match(src.slice(at), /^\s*$/);
  }
});

test('Lua: long strings and comments, operators, and numbers before `..`', () => {
  assert.deepEqual(kinds(luaTokens, 'x = [==[a]]b]==] --[[c\nd]] y ~= 1..2 -- e'), [
    ['name', 'x'], ['op', '='], ['string', '[==[a]]b]==]'], ['comment', '--[[c\nd]]'], ['name', 'y'], ['op', '~='],
    ['number', '1'], ['op', '..'], ['number', '2'], ['comment', '-- e'],
  ]);
  assert.deepEqual(kinds(luaTokens, '"a\\"b\nc'), [['string', '"a\\"b'], ['name', 'c']]);
});

test('JavaScript: templates with fields, regular expressions and division', () => {
  assert.deepEqual(texts(javascriptTokens, 'const s = `a ${b + `c${"}"}`} d`;'), ['const', 's', '=', '`a ${b + `c${"}"}`} d`', ';']);
  assert.deepEqual(texts(javascriptTokens, 'x = a / b / c; y = /[/]x/gi.test(z)'), [
    'x', '=', 'a', '/', 'b', '/', 'c', ';', 'y', '=', '/[/]x/gi', '.', 'test', '(', 'z', ')',
  ]);
  assert.deepEqual(texts(javascriptTokens, 'return /a/; f(x) / 2'), ['return', '/a/', ';', 'f', '(', 'x', ')', '/', '2']);
  assert.deepEqual(texts(javascriptTokens, 'a?.b ?? c?.5:1 >>>= #p 10n'), ['a', '?.', 'b', '??', 'c', '?', '.5', ':', '1', '>>>=', '#p', '10n']);
  assert.deepEqual(texts(javascriptTokens, "'a\nb"), ["'a", 'b']);
});

test('Rust: characters, lifetimes, raw strings, nested comments, numbers and ranges', () => {
  assert.deepEqual(kinds(rustTokens, "fn f<'a>(c: char) { 'x' '\\n' b'y' }"), [
    ['name', 'fn'], ['name', 'f'], ['op', '<'], ['name', "'a"], ['op', '>'], ['op', '('], ['name', 'c'], ['op', ':'],
    ['name', 'char'], ['op', ')'], ['op', '{'], ['string', "'x'"], ['string', "'\\n'"], ['string', "b'y'"], ['op', '}'],
  ]);
  assert.deepEqual(texts(rustTokens, 'r#"a "b" c"# br"x" "multi\nline" /* a /* b */ c */ r#type'), [
    'r#"a "b" c"#', 'br"x"', '"multi\nline"', 'r#type',
  ]);
  assert.deepEqual(texts(rustTokens, '0..=10 1.5e3f64 0xffu8 x.0 1.max(2) 1..n'), [
    '0', '..=', '10', '1.5e3f64', '0xffu8', 'x', '.', '0', '1', '.', 'max', '(', '2', ')', '1', '..', 'n',
  ]);
  assert.deepEqual(texts(rustTokens, 'println!("{x}"); a::b -> c => d'), ['println', '!', '(', '"{x}"', ')', ';', 'a', '::', 'b', '->', 'c', '=>', 'd']);
});

test('Go: a semicolon at each line break that ends a statement, and nowhere else', () => {
  const src = 'x := f(a,\n  b)\nreturn\n}\nif x {\n  y++ // c\n}\nz = 1 /* a\nb */ w';
  assert.deepEqual(kinds(goTokens, src).filter(([k]) => k !== 'comment'), [
    ['name', 'x'], ['op', ':='], ['name', 'f'], ['op', '('], ['name', 'a'], ['op', ','], ['name', 'b'], ['op', ')'],
    ['newline', '\n'], ['name', 'return'], ['newline', '\n'], ['op', '}'], ['newline', '\n'],
    ['name', 'if'], ['name', 'x'], ['op', '{'], ['name', 'y'], ['op', '++'], ['newline', '\n'], ['op', '}'],
    ['newline', '\n'], ['name', 'z'], ['op', '='], ['number', '1'], ['newline', ''], ['name', 'w'],
  ]);
  assert.deepEqual(texts(goTokens, 'for i := 0; i < n; i++ {'), ['for', 'i', ':=', '0', ';', 'i', '<', 'n', ';', 'i', '++', '{']);
  assert.deepEqual(kinds(goTokens, 'x\n'), [['name', 'x'], ['newline', '\n']]);
  assert.deepEqual(kinds(goTokens, 'x'), [['name', 'x']], 'none at the end of the text');
  assert.deepEqual(texts(goTokens, "s := `a\nb` + 'c' &^= 0x1p-2i"), ['s', ':=', '`a\nb`', '+', "'c'", '&^=', '0x1p-2i']);
});

test('OCaml: nested comments with strings, characters, type variables and operators', () => {
  assert.deepEqual(kinds(ocamlTokens, '(* a (* b *) "*)" *) let f (x : \'a) = x |> g'), [
    ['comment', '(* a (* b *) "*)" *)'], ['name', 'let'], ['name', 'f'], ['op', '('], ['name', 'x'], ['op', ':'],
    ['op', "'"], ['name', 'a'], ['op', ')'], ['op', '='], ['name', 'x'], ['op', '|>'], ['name', 'g'],
  ]);
  assert.deepEqual(texts(ocamlTokens, "'c' '\\n' {|raw \"|} {id|x|}|id} [|1; 2|] x' 1.5e3 a +. b ;;"), [
    "'c'", "'\\n'", '{|raw "|}', '{id|x|}|id}', '[|', '1', ';', '2', '|]', "x'", '1.5e3', 'a', '+.', 'b', ';;',
  ]);
});

test('Clojure: commas are spacing; symbols, keywords, characters and reader macros', () => {
  assert.deepEqual(kinds(clojureTokens, '(defn f [x, y] ; c\n  #{:a ::b} #"re" \\a \\newline @x ~@y #(+ % -1))'), [
    ['op', '('], ['name', 'defn'], ['name', 'f'], ['op', '['], ['name', 'x'], ['name', 'y'], ['op', ']'],
    ['comment', '; c'], ['op', '#{'], ['name', ':a'], ['name', '::b'], ['op', '}'], ['string', '#"re"'],
    ['string', '\\a'], ['string', '\\newline'], ['op', '@'], ['name', 'x'], ['op', '~@'], ['name', 'y'], ['op', '#('],
    ['name', '+'], ['name', '%'], ['number', '-1'], ['op', ')'], ['op', ')'],
  ]);
  assert.deepEqual(texts(clojureTokens, "(swap! a update :n inc) 'x 1/2 3.5M even?"), [
    '(', 'swap!', 'a', 'update', ':n', 'inc', ')', "'", 'x', '1/2', '3.5M', 'even?',
  ]);
});
