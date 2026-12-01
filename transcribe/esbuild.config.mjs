/* Three builds from one config.
 *
 *  - `production` / default: the extension bundle, `dist/extension.js`; the
 *    TypeScript server plugin, `typescript-plugin/index.js`, which npm links
 *    into node_modules as the package `transcribe-typescript-plugin`, where
 *    the server looks for it; the
 *    sidebar's page script, `dist/panel.js`, which runs in a webview and
 *    so is bundled for a browser; and p5.js, copied as it is, for the
 *    panel that draws a sketch: `dist/p5.min.js`, 2.x, and
 *    `dist/p5-v1.min.js`, 1.x, for an example made for it.
 *  - `test`: the headless suite, so `node --test` can run it. Nothing is
 *    external here, `vscode` included, so a pure module that reaches for
 *    `vscode` fails to build instead of quietly becoming untestable. Only
 *    `typescript`, whose scanner a test compares with, is left to Node.
 *  - `e2e`: the suite that runs inside a real VS Code, `dist-test/`.
 */
import esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/* Found rather than listed: a test file that is never built is a test file
   that silently never runs. */
function findTests(dir, suffix) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return findTests(path, suffix);
    return entry.name.endsWith(suffix) ? [path] : [];
  });
}

const mode = process.argv[2];

if (mode === 'test') {
  await esbuild.build({
    // The p5.js editor prototype's pure modules are tested with the rest.
    entryPoints: [...findTests('src', '.test.ts'), ...findTests('prototype-p5-editor-extension', '.test.ts')],
    outdir: 'build-test',
    format: 'esm',
    platform: 'node',
    target: 'node20',
    bundle: true,
    outExtension: { '.js': '.mjs' },
    external: ['typescript'],
    logLevel: 'warning',
  });
} else if (mode === 'e2e') {
  await esbuild.build({
    entryPoints: findTests('test/e2e', '.test.ts'),
    outdir: 'dist-test',
    format: 'cjs',
    platform: 'node',
    target: 'node20',
    bundle: true,
    external: ['vscode', 'mocha'],
    sourcemap: 'inline',
    logLevel: 'warning',
  });
} else {
  const production = mode === 'production';
  mkdirSync('dist', { recursive: true });
  copyFileSync('node_modules/p5/lib/p5.min.js', 'dist/p5.min.js');
  copyFileSync('node_modules/p5/license.txt', 'dist/p5.license.txt');
  copyFileSync('node_modules/p5-v1/lib/p5.min.js', 'dist/p5-v1.min.js');
  const common = {
    bundle: true,
    sourcemap: production ? false : 'inline',
    minify: production,
    logLevel: 'info',
  };
  const contexts = await Promise.all([
    esbuild.context({
      ...common,
      entryPoints: ['src/extension.ts'],
      outfile: 'dist/extension.js',
      format: 'cjs',
      platform: 'node',
      target: 'node20',
      external: ['vscode'],
    }),
    esbuild.context({
      ...common,
      entryPoints: ['src/typeScriptPlugin.ts'],
      outfile: 'typescript-plugin/index.js',
      format: 'cjs',
      platform: 'node',
      target: 'node20',
    }),
    esbuild.context({
      ...common,
      entryPoints: ['src/webview/panel.ts'],
      outfile: 'dist/panel.js',
      format: 'iife',
      platform: 'browser',
      target: 'es2022',
    }),
  ]);
  if (production) {
    await Promise.all(contexts.map((ctx) => ctx.rebuild()));
    await Promise.all(contexts.map((ctx) => ctx.dispose()));
  } else {
    await Promise.all(contexts.map((ctx) => ctx.watch()));
  }
}
