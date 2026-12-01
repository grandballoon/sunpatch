import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

import { LANGUAGES, typingLanguageId } from './languages';
import { AIDS_OFF, isTyping, PLUGIN_NAME, pluginConfig, readPluginConfig, TYPESCRIPT_SERVED, withoutAids } from './typeScriptPlugin';

test('only a JavaScript or TypeScript file being typed is the plugin’s', () => {
  assert.deepEqual(pluginConfig({ language: 'typescript', path: '/w/transcriptions/scene.ts' }), { typing: ['/w/transcriptions/scene.ts'] });
  assert.deepEqual(pluginConfig({ language: 'javascript', path: '/w/transcriptions/a.js' }), { typing: ['/w/transcriptions/a.js'] });
  assert.deepEqual(pluginConfig({ language: 'python', path: '/w/transcriptions/a.py' }), { typing: [] });
  assert.deepEqual(pluginConfig(null), { typing: [] });
});

test('the config reads back, leaving out anything else', () => {
  assert.deepEqual(readPluginConfig({ typing: ['/a.ts', 3, null] }), { typing: ['/a.ts'] });
  for (const raw of [undefined, null, 'x', {}, { typing: 'a' }]) assert.deepEqual(readPluginConfig(raw), { typing: [] });
});

test('a file is matched by its path, in the file system’s own case', () => {
  const config = { typing: ['C:\\w\\transcriptions\\Scene.ts'] };
  assert.equal(isTyping(config, 'C:/w/transcriptions/Scene.ts', true), true);
  assert.equal(isTyping(config, 'c:/w/transcriptions/scene.ts', true), false);
  assert.equal(isTyping(config, 'c:/w/transcriptions/scene.ts', false), true);
  assert.equal(isTyping(config, 'C:/w/samples/Scene.ts', false), false);
});

/** A language service of the fakes' names, each saying it was asked. */
function fakeService(names: readonly string[]): Record<string, (...args: unknown[]) => unknown> {
  return Object.fromEntries(names.map((n) => [n, (...args: unknown[]) => `${n}(${args.join(', ')})`]));
}

test('in a file being typed, the aids have nothing to offer, and the hover is the service’s own', () => {
  const service = withoutAids(fakeService(['getQuickInfoAtPosition', 'getCompletionsAtPosition', 'getSemanticDiagnostics', 'getDefinitionAtPosition']), (f) => f === '/typing.ts');
  assert.equal(service.getQuickInfoAtPosition!('/typing.ts', 4), 'getQuickInfoAtPosition(/typing.ts, 4)');
  assert.equal(service.getDefinitionAtPosition!('/typing.ts', 4), 'getDefinitionAtPosition(/typing.ts, 4)');
  assert.equal(service.getCompletionsAtPosition!('/typing.ts', 4), undefined);
  assert.deepEqual(service.getSemanticDiagnostics!('/typing.ts'), []);
});

test('in any other file, every aid is the service’s own', () => {
  const service = withoutAids(fakeService(['getCompletionsAtPosition', 'getSemanticDiagnostics']), (f) => f === '/typing.ts');
  assert.equal(service.getCompletionsAtPosition!('/other.ts', 4), 'getCompletionsAtPosition(/other.ts, 4)');
  assert.equal(service.getSemanticDiagnostics!('/other.ts'), 'getSemanticDiagnostics(/other.ts)');
});

test('every aid turned off is a method of TypeScript’s own language service, and the hover is not one', () => {
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => ({}),
    getScriptFileNames: () => [],
    getScriptVersion: () => '0',
    getScriptSnapshot: () => undefined,
    getCurrentDirectory: () => '/',
    getDefaultLibFileName: () => 'lib.d.ts',
    fileExists: () => false,
    readFile: () => undefined,
  };
  const service = ts.createLanguageService(host);
  const methods = new Set(Object.keys(service));
  for (const name of Object.keys(AIDS_OFF)) assert.ok(methods.has(name), `${name} is not a LanguageService method`);
  assert.ok(methods.has('getQuickInfoAtPosition'));
  assert.equal('getQuickInfoAtPosition' in AIDS_OFF, false);
  // The wrapped service has every method the real one has.
  assert.deepEqual(new Set(Object.keys(withoutAids(service, () => true))), methods);
});

test('package.json gives the JavaScript and TypeScript twins, and only them, to the TypeScript server', () => {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  const twins = LANGUAGES.filter((l) => TYPESCRIPT_SERVED.includes(l.id)).map(typingLanguageId);
  assert.deepEqual(pkg.contributes.typescriptServerPlugins, [{ name: PLUGIN_NAME, enableForWorkspaceTypeScriptVersions: true, languages: twins }]);
});

test('the plugin is a dependency, so npm links it where the server looks, and vsce packs it', () => {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies, { [PLUGIN_NAME]: 'file:typescript-plugin' });
  assert.ok(!/--no-dependencies/.test(pkg.scripts.package), 'vsce packs dependencies');
  // npm links the plugin's folder, so vsce must follow the link to pack what is in it.
  assert.match(pkg.scripts.package, /vsce package --follow-symlinks /);
  const plugin = JSON.parse(readFileSync(join(process.cwd(), 'typescript-plugin', 'package.json'), 'utf8'));
  assert.equal(plugin.name, PLUGIN_NAME);
  assert.match(readFileSync(join(process.cwd(), '.vscodeignore'), 'utf8'), new RegExp(`^!node_modules/${PLUGIN_NAME}/\\*\\*$`, 'm'));
});

test('vsce, as the package script runs it, packs the plugin', () => {
  const vsce = join(process.cwd(), 'node_modules', '.bin', 'vsce');
  const packed = execFileSync(vsce, ['ls', '--follow-symlinks'], { encoding: 'utf8' }).split('\n');
  assert.ok(packed.includes(`node_modules/${PLUGIN_NAME}/package.json`), packed.join('\n'));
  assert.ok(packed.includes(`node_modules/${PLUGIN_NAME}/index.js`), 'built before the tests, as every build builds it');
});
