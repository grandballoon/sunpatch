/* Running a typed program: carries out the RunPlan its language makes
 * (core/languages.ts). A program runs in a terminal of its own, which runs
 * the program itself rather than a shell, so no path needs quoting, and a
 * program that asks for input can have it. A p5.js sketch is drawn in a
 * panel beside the editor instead.
 */

import * as vscode from 'vscode';

import type { RunPlan } from './core/languages';
import type { SketchView } from './sketchView';

interface PythonApi {
  environments?: {
    getActiveEnvironmentPath(resource?: vscode.Uri): { path: string };
    resolveEnvironment(env: { path: string }): Promise<{ executable: { uri?: vscode.Uri } } | undefined>;
  };
}

/** A plan the shell can carry out: JavaScript's is decided first. */
export type ShellPlan = Exclude<RunPlan, { kind: 'javascript' }>;
type TerminalPlan = Exclude<ShellPlan, { kind: 'sketch' }>;

/** The Python the Python extension has chosen for `file`, or else the PATH's. */
async function pythonFor(file: vscode.Uri): Promise<string> {
  try {
    const extension = vscode.extensions.getExtension<PythonApi>('ms-python.python');
    const api = extension && (extension.isActive ? extension.exports : await extension.activate());
    const environments = api?.environments;
    if (environments) {
      const active = environments.getActiveEnvironmentPath(file);
      const resolved = await environments.resolveEnvironment(active);
      const executable = resolved?.executable.uri?.fsPath;
      if (executable) return executable;
    }
  } catch {
    // No Python extension, or it could not say: fall back to the PATH's.
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

/** The program a terminal runs for `plan`, and its arguments. */
async function program(plan: TerminalPlan, file: vscode.Uri): Promise<[string, string[]]> {
  switch (plan.kind) {
    case 'python':
      return [await pythonFor(file), [plan.file]];
    case 'process':
      return [plan.command, plan.args];
    case 'shell':
      return ['/bin/sh', ['-c', plan.script, 'sh', ...plan.args]];
  }
}

export class Runner implements vscode.Disposable {
  private terminal: vscode.Terminal | undefined;

  constructor(private readonly sketches: SketchView) {}

  /** Runs `file`, a copy of a sample in `sampleFolder`, as `plan` says. */
  async run(plan: ShellPlan, file: vscode.Uri, sampleFolder: vscode.Uri): Promise<void> {
    const name = file.path.split('/').pop()!;
    if (plan.kind === 'sketch') {
      this.sketches.show(plan, sampleFolder);
      return;
    }
    const [shellPath, shellArgs] = await program(plan, file);
    this.terminal?.dispose();
    this.terminal = vscode.window.createTerminal({
      name: `Run ${name}`,
      shellPath,
      shellArgs,
      cwd: vscode.Uri.joinPath(file, '..'),
      iconPath: new vscode.ThemeIcon('play'),
    });
    this.terminal.show();
  }

  dispose(): void {
    this.terminal?.dispose();
  }
}
