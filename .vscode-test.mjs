/* The end-to-end suite runs inside a real VS Code, against a throwaway copy of
 * the fixture workspace, so the tests can make and edit files without
 * touching the repository. */
import { defineConfig } from '@vscode/test-cli';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workspace = mkdtempSync(join(tmpdir(), 'transcribe-e2e-'));
cpSync('test/fixture', workspace, { recursive: true });

export default defineConfig({
  files: 'dist-test/**/*.test.js',
  workspaceFolder: workspace,
  launchArgs: ['--disable-extensions'],
  mocha: { ui: 'tdd', timeout: 20_000 },
});
