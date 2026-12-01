/* Autocomplete in the file being typed: carries out core/typingAids.ts.
 * Shell: it reads the `transcribe.autocomplete` setting and writes the
 * suggestion settings for each typing twin into the user's settings.
 */

import * as vscode from 'vscode';

import { LANGUAGES, typingLanguageId } from './core/languages';
import { autocompleteSettings } from './core/typingAids';

const SETTING = 'transcribe.autocomplete';

const autocompleteOn = (): boolean => vscode.workspace.getConfiguration().get<boolean>(SETTING, false);

/** Makes each typing twin's suggestion settings what `transcribe.autocomplete` says. */
export async function applyAutocomplete(): Promise<void> {
  const settings = autocompleteSettings(autocompleteOn());
  for (const language of LANGUAGES) {
    const config = vscode.workspace.getConfiguration(undefined, { languageId: typingLanguageId(language) });
    for (const [key, value] of Object.entries(settings)) {
      const now = config.inspect(key)?.globalLanguageValue;
      if (JSON.stringify(now) === JSON.stringify(value)) continue;
      await config.update(key, value, vscode.ConfigurationTarget.Global, true);
    }
  }
}

/** Turns autocomplete on if it is off, and off if it is on. */
export async function toggleAutocomplete(): Promise<void> {
  const on = !autocompleteOn();
  await vscode.workspace.getConfiguration().update(SETTING, on, vscode.ConfigurationTarget.Global);
  void vscode.window.setStatusBarMessage(`Transcribe: autocomplete ${on ? 'on' : 'off'}`, 3000);
}

/** Keeps the twins' settings in step with `transcribe.autocomplete`. */
export function watchAutocomplete(): vscode.Disposable {
  void applyAutocomplete();
  return vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(SETTING)) void applyAutocomplete();
  });
}
