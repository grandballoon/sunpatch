/* The languages a sample can be in, and everything the extension knows of
 * each: its files, its tokens, the words to colour, and how to run it. Pure
 * data and functions over it; adding a language is adding one entry here (and
 * its language contribution in package.json, which a test checks).
 */

import { clojureTokens } from './lex/clojure';
import { goTokens } from './lex/go';
import { javascriptTokens } from './lex/javascript';
import { luaTokens } from './lex/lua';
import { ocamlTokens } from './lex/ocaml';
import { pythonTokens } from './lex/python';
import { rustTokens } from './lex/rust';
import type { SketchDocument } from './sketch';
import type { Syntax } from './tokens';

/** How to run a typed program, as data for the shell to carry out. */
export type RunPlan =
  /** With the Python the Python extension has chosen, or else `python3`. */
  | { kind: 'python'; file: string }
  /** A program run directly in a terminal, so no argument needs quoting. */
  | { kind: 'process'; command: string; args: string[] }
  /** A POSIX shell script run with `sh -c script sh ...args`, for a program
   *  that is built and then run. Its arguments are `$1` and on, unquoted. */
  | { kind: 'shell'; script: string; args: string[] }
  /** A JavaScript file: a p5.js sketch if it and the files beside it make
   *  one, and otherwise a program for Node. Which it is needs those files,
   *  so the shell reads them and core/sketch.ts's `javascriptPlan` decides. */
  | { kind: 'javascript'; file: string }
  /** A p5.js sketch, drawn in a panel beside the editor, from the page
   *  `document` describes. */
  | { kind: 'sketch'; title: string; document: SketchDocument };

/** The words the sidebar's highlighter colours. */
export interface Words {
  keywords: ReadonlySet<string>;
  constants: ReadonlySet<string>;
  builtins: ReadonlySet<string>;
  /** Words after which a name is a function's (`def`, `fn`). */
  functionAfter: ReadonlySet<string>;
  /** Words after which a name is a type's (`class`, `struct`). */
  typeAfter: ReadonlySet<string>;
  /** What can follow a function's name where it is called: `(`, and `!` for a Rust macro. */
  callMarks: readonly string[];
  /** Names that start with a capital are types (or modules, or constructors). */
  capitalizedTypes: boolean;
  /** A Lisp: the name after `(` is what is called. */
  lisp: boolean;
  /** Names with this prefix are constants, as Clojure's `:keywords` are. */
  constantPrefix: string | null;
}

export type LanguageId = 'python' | 'javascript' | 'typescript' | 'rust' | 'go' | 'lua' | 'clojure' | 'ocaml';

export interface Language extends Syntax {
  /** VS Code's id for the language, which the typed file goes back to. */
  id: LanguageId;
  name: string;
  /** Its files' extensions, the dot included, the main one first. */
  extensions: readonly string[];
  /** A string first in the file says what it is about, as a Python docstring. */
  docstrings: boolean;
  words: Words;
  /** How to run `file`. */
  run(file: string): RunPlan;
}

const set = (words: string): ReadonlySet<string> => new Set(words.split(/\s+/).filter(Boolean));

const words = (w: Partial<Words> & Pick<Words, 'keywords'>): Words => ({
  constants: set(''),
  builtins: set(''),
  functionAfter: set(''),
  typeAfter: set(''),
  callMarks: ['('],
  capitalizedTypes: false,
  lisp: false,
  constantPrefix: null,
  ...w,
});

const python: Language = {
  id: 'python',
  name: 'Python',
  extensions: ['.py'],
  tokens: pythonTokens,
  lineBreaks: true,
  commentOpeners: ['#'],
  docstrings: true,
  words: words({
    keywords: set(`and as assert async await break class continue def del elif else except finally for from global if
      import in is lambda nonlocal not or pass raise return try while with yield`),
    constants: set('True False None self cls'),
    builtins: set(`abs all any bin bool chr dict dir divmod enumerate filter float format getattr hasattr hash hex id
      input int isinstance issubclass iter len list map max min next object open ord pow print range repr reversed
      round set setattr sorted str sum super tuple type zip`),
    functionAfter: set('def'),
    typeAfter: set('class'),
  }),
  run: (file) => ({ kind: 'python', file }),
};

const JS_KEYWORDS = `async await break case catch class const continue debugger default delete do else export extends
  finally for function if import in instanceof let new of return static super switch throw try typeof var void while
  with yield get set from`;
const JS_CONSTANTS = 'true false null undefined this NaN Infinity';
const JS_BUILTINS = `console Math JSON Object Array String Number Boolean Promise Map Set Date Error RegExp Symbol
  parseInt parseFloat setTimeout setInterval clearTimeout clearInterval`;

/** p5.js's functions and variables, which a sketch uses as builtins. */
const P5_BUILTINS = `createCanvas resizeCanvas background clear fill noFill stroke noStroke strokeWeight ellipse circle
  rect square line point triangle quad arc text textSize textAlign textFont random randomSeed noise map constrain dist
  lerp lerpColor width height windowWidth windowHeight mouseX mouseY pmouseX pmouseY mouseIsPressed mouseButton key
  keyCode keyIsDown frameCount frameRate deltaTime millis push pop translate rotate scale color colorMode red green
  blue alpha hue saturation brightness HSB RGB PI TWO_PI HALF_PI QUARTER_PI CENTER CORNER LEFT RIGHT TOP BOTTOM CLOSE
  DEGREES RADIANS angleMode rectMode ellipseMode sin cos tan atan2 sqrt sq pow abs floor ceil round min max noLoop loop
  redraw beginShape endShape vertex curveVertex createVector loadImage image tint noTint print setup draw mousePressed
  mouseReleased mouseMoved mouseDragged keyPressed keyReleased windowResized`;

/** Node, without the warnings it gives for a file with no package.json to
 *  say it is a module, and for running TypeScript. */
export const node = (file: string): Extract<RunPlan, { kind: 'process' }> => ({
  kind: 'process',
  command: 'node',
  args: ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--disable-warning=ExperimentalWarning', file],
});

/** Whether a JavaScript file is a p5.js sketch: it defines `setup` or
 *  `draw`, or makes a `new p5`. */
export function isSketch(text: string): boolean {
  const tokens = javascriptTokens(text).filter((t) => t.kind !== 'comment');
  return tokens.some(
    (t, i) =>
      (t.text === 'function' && ['setup', 'draw'].includes(tokens[i + 1]?.text ?? '')) ||
      (t.text === 'new' && tokens[i + 1]?.text === 'p5'),
  );
}

const javascript: Language = {
  id: 'javascript',
  name: 'JavaScript',
  extensions: ['.js', '.mjs'],
  tokens: javascriptTokens,
  lineBreaks: false,
  commentOpeners: ['//', '/*'],
  docstrings: false,
  words: words({
    keywords: set(JS_KEYWORDS),
    constants: set(JS_CONSTANTS),
    builtins: set(`${JS_BUILTINS} ${P5_BUILTINS}`),
    functionAfter: set('function'),
    typeAfter: set('class'),
    capitalizedTypes: true,
  }),
  run: (file) => ({ kind: 'javascript', file }),
};

const typescript: Language = {
  ...javascript,
  id: 'typescript',
  name: 'TypeScript',
  extensions: ['.ts', '.mts'],
  words: words({
    keywords: set(`${JS_KEYWORDS} interface type enum implements private protected public readonly declare namespace
      abstract keyof infer is satisfies as`),
    constants: set(JS_CONSTANTS),
    builtins: set(`${JS_BUILTINS} number string boolean bigint symbol object any unknown never Record Partial
      Readonly Array ReadonlyArray`),
    functionAfter: set('function'),
    typeAfter: set('class interface type enum'),
    capitalizedTypes: true,
  }),
  // Node runs TypeScript itself, dropping its types (Node 22.18 and later).
  run: node,
};

const rust: Language = {
  id: 'rust',
  name: 'Rust',
  extensions: ['.rs'],
  tokens: rustTokens,
  lineBreaks: false,
  commentOpeners: ['//', '/*'],
  docstrings: false,
  words: words({
    keywords: set(`as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod
      move mut pub ref return static struct super trait type unsafe use where while`),
    constants: set('true false self Self None Some Ok Err'),
    builtins: set(`println print eprintln eprint format vec panic assert assert_eq assert_ne write writeln String Vec
      Option Result Box HashMap i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str`),
    functionAfter: set('fn'),
    typeAfter: set('struct enum trait type union'),
    callMarks: ['(', '!'],
    capitalizedTypes: true,
  }),
  // Built into a folder of its own, run, and the folder removed.
  run: (file) => ({
    kind: 'shell',
    script: 'dir=$(mktemp -d) && rustc --edition 2021 -o "$dir/main" "$1" && "$dir/main"; status=$?; rm -rf "$dir"; exit $status',
    args: [file],
  }),
};

const go: Language = {
  id: 'go',
  name: 'Go',
  extensions: ['.go'],
  tokens: goTokens,
  lineBreaks: true,
  commentOpeners: ['//', '/*'],
  docstrings: false,
  words: words({
    keywords: set(`break case chan const continue default defer else fallthrough for func go goto if import interface
      map package range return select struct switch type var`),
    constants: set('true false nil iota'),
    builtins: set(`append cap clear close complex copy delete imag len make max min new panic print println real
      recover bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8
      uint16 uint32 uint64 uintptr any`),
    functionAfter: set('func'),
    typeAfter: set('type'),
  }),
  run: (file) => ({ kind: 'process', command: 'go', args: ['run', file] }),
};

const lua: Language = {
  id: 'lua',
  name: 'Lua',
  extensions: ['.lua'],
  tokens: luaTokens,
  lineBreaks: false,
  commentOpeners: ['--'],
  docstrings: false,
  words: words({
    keywords: set(`and break do else elseif end for function goto if in local not or repeat return then until while`),
    constants: set('true false nil self'),
    builtins: set(`print pairs ipairs type tostring tonumber select error assert pcall xpcall setmetatable
      getmetatable next rawget rawset rawequal require string table math io os coroutine utf8`),
    functionAfter: set('function'),
  }),
  run: (file) => ({ kind: 'process', command: 'lua', args: [file] }),
};

const clojure: Language = {
  id: 'clojure',
  name: 'Clojure',
  extensions: ['.clj', '.cljc'],
  tokens: clojureTokens,
  lineBreaks: false,
  commentOpeners: [';'],
  docstrings: false,
  words: words({
    keywords: set(`def defn defn- defmacro defonce let letfn fn if if-not if-let when when-not when-let cond condp case
      and or do loop recur ns require import quote try catch finally throw doseq dotimes for -> ->> as-> some->
      some->> cond-> defprotocol defrecord deftype reify binding`),
    constants: set('true false nil'),
    builtins: set(`println print prn str map mapv filter remove reduce first second rest next last cons conj assoc
      dissoc get get-in update update-in count range inc dec apply partial comp identity into vec vector list hash-map
      set keys vals frequencies group-by sort sort-by reverse take drop take-while drop-while every? some empty? not
      not= = < > <= >= + - * / mod quot rem max min zero? pos? neg? even? odd? nil? format atom swap! reset! deref
      merge concat interpose clojure.string/join clojure.string/split clojure.string/upper-case`),
    functionAfter: set('defn defn- defmacro'),
    typeAfter: set('defrecord deftype defprotocol'),
    lisp: true,
    constantPrefix: ':',
  }),
  run: (file) => ({ kind: 'process', command: 'clojure', args: ['-M', file] }),
};

const ocaml: Language = {
  id: 'ocaml',
  name: 'OCaml',
  extensions: ['.ml'],
  tokens: ocamlTokens,
  lineBreaks: false,
  commentOpeners: ['(*'],
  docstrings: false,
  words: words({
    keywords: set(`and as assert begin class constraint do done downto else end exception external for fun function
      functor if in include inherit initializer lazy let match method module mutable new nonrec object of open or
      private rec sig struct then to try type val virtual when while with`),
    constants: set('true false'),
    builtins: set(`print_string print_endline print_int print_float print_char print_newline string_of_int
      int_of_string string_of_float float_of_int int_of_float ref not fst snd failwith invalid_arg raise ignore
      int float string bool char unit list array option`),
    typeAfter: set('type module exception'),
    capitalizedTypes: true,
  }),
  // The toplevel runs a script without building it.
  run: (file) => ({ kind: 'process', command: 'ocaml', args: [file] }),
};

export const LANGUAGES: readonly Language[] = [python, javascript, typescript, rust, go, lua, clojure, ocaml];

/** The language of a file, by its name's extension, or null. */
export function languageOf(fileName: string): Language | null {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return null;
  const extension = fileName.slice(dot).toLowerCase();
  return LANGUAGES.find((l) => l.extensions.includes(extension)) ?? null;
}

/** Every extension a sample can have, the dot included. */
export const SAMPLE_EXTENSIONS: readonly string[] = LANGUAGES.flatMap((l) => l.extensions);

/** The language of the file being typed: the language, with the editor's
 *  typing aids off (see package.json). */
export function typingLanguageId(language: Language): string {
  return `${language.id}-transcription`;
}
