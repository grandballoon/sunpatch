/* Autocomplete in the file being typed, which the learner may turn on.
 *
 * Every typing aid is off for the typing twins by default (package.json's
 * configurationDefaults). Turning autocomplete on sets the suggestion
 * settings below for each twin in the user's settings; turning it off takes
 * them out again, so the defaults are back. Brackets and quotes are never
 * closed for the learner, as the check would read them as typed.
 *
 * The twins are languages of their own, so no language server reads them:
 * suggestions are words from open files, and inline completions.
 */

/** The settings autocomplete sets, as VS Code has them by default, except
 *  that words come from every open file, the sample's included. */
export const AUTOCOMPLETE_ON: Readonly<Record<string, unknown>> = {
  'editor.quickSuggestions': { other: 'on', comments: 'off', strings: 'off' },
  'editor.suggestOnTriggerCharacters': true,
  'editor.wordBasedSuggestions': 'allDocuments',
  'editor.parameterHints.enabled': true,
  'editor.inlineSuggest.enabled': true,
};

/** What each setting is to be in the user's settings for a typing twin:
 *  undefined to leave it to the defaults. */
export function autocompleteSettings(on: boolean): Record<string, unknown> {
  return Object.fromEntries(Object.keys(AUTOCOMPLETE_ON).map((key) => [key, on ? AUTOCOMPLETE_ON[key] : undefined]));
}
