/* Every sample in ../samples, in every language, retyped by someone who
 * skips its comments and spaces it their own way (and, in Python, indents
 * by half), checks as done; and every prefix of it, as it is typed, is never
 * a mistake.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

import { checkTranscription } from './check';
import { languageOf, LANGUAGES, type Language } from './languages';

const samplesFolder = join(process.cwd(), '..', 'samples');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : languageOf(entry.name) ? [path] : [];
  });
}

const samples = files(samplesFolder).map((path) => ({
  name: relative(samplesFolder, path),
  language: languageOf(path)!,
  src: readFileSync(path, 'utf8'),
}));

/** The sample, its comments left out and its spacing changed: in a language
 *  that reads layout, a blank line after each statement, indentation by
 *  half, one space where the sample has any; and in one that does not, each
 *  token on a line of its own, where the sample has space between. */
function retype(language: Language, src: string): string {
  let out = '';
  let at = 0;
  let indent = '';
  let lineStart = true;
  for (const t of language.tokens(src)) {
    const gap = src.slice(at, t.start);
    at = t.end;
    if (t.kind === 'comment') continue;
    if (t.kind === 'indent' || t.kind === 'dedent' || t.kind === 'badindent') {
      indent = ' '.repeat(t.text.length / 2);
      continue;
    }
    if (t.kind === 'newline') {
      out += '\n\n';
      lineStart = true;
      continue;
    }
    if (lineStart) out += indent;
    else if (!language.lineBreaks) out += /\s|,/.test(gap) ? '\n' : '';
    // Inside brackets a line break may go anywhere; elsewhere one space.
    else out += gap.includes('\n') ? gap.replace(/[ \t]+/g, ' ') : gap === '' ? '' : ' ';
    lineStart = false;
    out += t.text;
  }
  return out;
}

test('there are samples in every language', () => {
  for (const language of LANGUAGES) {
    assert.ok(samples.filter((s) => s.language === language).length >= 4, language.name);
  }
});

test('every sample, retyped another way, checks as done', () => {
  for (const { name, language, src } of samples) {
    const typed = retype(language, src);
    assert.notEqual(typed, src);
    const check = checkTranscription(language, src, typed);
    assert.equal(check.state, 'done', `${name}: ${check.mistake?.message}\n${typed}`);
  }
});

test('typing a sample through, a character at a time, makes no mistake', () => {
  for (const { name, language, src } of samples) {
    const tokens = language.tokens(src);
    const insideString = (offset: number): boolean =>
      tokens.some((t) => (t.kind === 'string' || t.kind === 'comment') && t.start < offset && offset < t.end);
    for (let n = 0; n <= src.length; n++) {
      const typed = src.slice(0, n);
      // A line typed so far ends where the learner is: on a space, the word
      // before it is finished, which may be early in a string.
      if (/[^\S\n]$/.test(typed) && !insideString(n)) continue;
      const check = checkTranscription(language, src, typed);
      assert.notEqual(check.state, 'error', `${name} at ${n}: ${check.mistake?.message}\n${typed.slice(-60)}`);
    }
  }
});
