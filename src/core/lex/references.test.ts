/* The languages' own lexers are the reference, where they can be run:
 * TypeScript's scanner, which the TypeScript package carries, for
 * JavaScript and TypeScript; and Go's go/scanner, when Go is installed, for
 * Go, the semicolons it puts in included. (Python's is in python.test.ts.)
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import ts from 'typescript';

import type { Token } from '../tokens';
import { goTokens } from './go';
import { javascriptTokens } from './javascript';

const root = process.cwd();
const samples = (folder: string, extension: string): string[] =>
  readdirSync(join(root, '..', 'samples', folder))
    .filter((f) => f.endsWith(extension))
    .map((f) => join(root, '..', 'samples', folder, f));

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return tsFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

function kindOf(kind: ts.SyntaxKind): Token['kind'] {
  if (kind === ts.SyntaxKind.Identifier || kind === ts.SyntaxKind.PrivateIdentifier) return 'name';
  if (kind >= ts.SyntaxKind.FirstKeyword && kind <= ts.SyntaxKind.LastKeyword) return 'name';
  if (kind === ts.SyntaxKind.NumericLiteral || kind === ts.SyntaxKind.BigIntLiteral) return 'number';
  if (
    kind === ts.SyntaxKind.StringLiteral ||
    kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral ||
    kind === ts.SyntaxKind.TemplateHead ||
    kind === ts.SyntaxKind.RegularExpressionLiteral
  ) {
    return 'string';
  }
  return 'op';
}

/** Each of our tokens, checked against what TypeScript's scanner reads at
 *  the same place: the same start, end and kind. TypeScript's scanner leaves
 *  `/` and `>` for its parser to read again, as a regular expression or a
 *  `>>`; we read them again as our own token says. A template with fields
 *  is ours whole, but the scanner's in pieces: its head must start ours. */
function compareWithTypeScript(path: string): void {
  const src = readFileSync(path, 'utf8');
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, src);
  let at = 0;
  for (const ours of javascriptTokens(src).filter((t) => t.kind !== 'comment')) {
    scanner.resetTokenState(at);
    let kind = scanner.scan();
    if (kind === ts.SyntaxKind.SlashToken || kind === ts.SyntaxKind.SlashEqualsToken) {
      if (ours.kind === 'string') kind = scanner.reScanSlashToken();
    } else if (kind === ts.SyntaxKind.GreaterThanToken) {
      kind = scanner.reScanGreaterToken();
    }
    const where = `${path} at ${ours.start}: ${JSON.stringify(ours.text.slice(0, 40))}`;
    assert.equal(scanner.getTokenStart(), ours.start, where);
    assert.equal(kindOf(kind), ours.kind, where);
    if (kind === ts.SyntaxKind.TemplateHead) assert.ok(ours.text.startsWith(scanner.getTokenText()), where);
    else assert.equal(scanner.getTokenEnd(), ours.end, where);
    at = ours.end;
  }
  scanner.resetTokenState(at);
  assert.equal(scanner.scan(), ts.SyntaxKind.EndOfFileToken, `${path}: tokens after the last of ours`);
}

test('the same tokens as TypeScript’s own scanner', () => {
  const files = [
    ...tsFiles(join(root, 'src')),
    ...tsFiles(join(root, 'test')),
    join(root, 'node_modules', 'typescript', 'lib', 'lib.es5.d.ts'),
    join(root, 'node_modules', 'typescript', 'lib', 'lib.dom.d.ts'),
    join(root, 'node_modules', 'esbuild', 'lib', 'main.js'),
    join(root, 'esbuild.config.mjs'),
    ...samples('typescript', '.ts'),
    ...samples('p5js', '.js'),
  ];
  assert.ok(files.length > 30);
  for (const path of files) compareWithTypeScript(path);
});

const GO_SCANNER = `package main

import (
	"encoding/json"
	"go/scanner"
	"go/token"
	"os"
)

func main() {
	src, _ := os.ReadFile(os.Args[1])
	fset := token.NewFileSet()
	file := fset.AddFile(os.Args[1], -1, len(src))
	var s scanner.Scanner
	s.Init(file, src, nil, 0)
	out := [][2]string{}
	for {
		_, tok, lit := s.Scan()
		if tok == token.EOF {
			break
		}
		switch {
		case tok == token.SEMICOLON && lit != ";":
			out = append(out, [2]string{"newline", ""})
		case tok == token.IDENT || tok.IsKeyword():
			out = append(out, [2]string{"name", lit})
		case tok == token.INT || tok == token.FLOAT || tok == token.IMAG:
			out = append(out, [2]string{"number", lit})
		case tok == token.STRING || tok == token.CHAR:
			out = append(out, [2]string{"string", lit})
		default:
			out = append(out, [2]string{"op", tok.String()})
		}
	}
	json.NewEncoder(os.Stdout).Encode(out)
}
`;

const goRoot = (() => {
  try {
    return execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
})();

/** The tokens, the end of the last line left out, as it is optional. */
function trimEnd(tokens: string[][]): string[][] {
  const out = [...tokens];
  while (out.length && out[out.length - 1]![0] === 'newline') out.pop();
  return out;
}

test('the same tokens as Go’s own scanner, semicolons included', { skip: !goRoot && 'needs go' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'transcribe-go-'));
  writeFileSync(join(dir, 'main.go'), GO_SCANNER);
  execFileSync('go', ['build', '-o', join(dir, 'scan'), join(dir, 'main.go')]);
  const files = [
    ...['fmt/print.go', 'strings/strings.go', 'sort/sort.go', 'bufio/scan.go', 'encoding/json/decode.go', 'math/big/nat.go']
      .map((f) => join(goRoot!, 'src', f)),
    ...samples('go', '.go'),
  ];
  for (const path of files) {
    const theirs: string[][] = JSON.parse(execFileSync(join(dir, 'scan'), [path], { encoding: 'utf8', maxBuffer: 64 << 20 }));
    const ours = goTokens(readFileSync(path, 'utf8'))
      .filter((t) => t.kind !== 'comment')
      .map((t) => [t.kind, t.kind === 'newline' ? '' : t.text]);
    assert.deepEqual(trimEnd(ours), trimEnd(theirs), path);
  }
});
