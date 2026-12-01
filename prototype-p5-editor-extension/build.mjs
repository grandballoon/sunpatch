/* PROTOTYPE. Builds the unpacked extension into dist/. Run from transcribe/:
 *   node prototype-p5-editor-extension/build.mjs
 */
import esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractDocs } from './extract-docs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const samplesDir = join(here, '../../samples/p5js');
const out = join(here, 'dist');

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? jsFiles(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []))
    .sort();
}

writeFileSync(
  join(here, 'samples.generated.json'),
  JSON.stringify(jsFiles(samplesDir).map((f) => ({ path: relative(samplesDir, f), text: readFileSync(f, 'utf8') }))),
);

writeFileSync(join(here, 'docs.generated.json'), JSON.stringify(extractDocs(join(here, '../node_modules/p5/types/global.d.ts'))));

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of ['manifest.json', 'panel.html', 'panel.css']) copyFileSync(join(here, f), join(out, f));

await esbuild.build({
  entryPoints: ['page', 'bridge', 'panel', 'background'].map((n) => join(here, `${n}.ts`)),
  outdir: out,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
  logLevel: 'info',
});
