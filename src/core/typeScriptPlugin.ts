/* Documentation on hover for the file being typed, from VS Code's own
 * TypeScript support, with nothing else of it. Pure.
 *
 * The JavaScript and TypeScript typing twins are given to VS Code's
 * TypeScript server (see `typescriptServerPlugins` in package.json), so it
 * reads the file being typed at its own path, with the workspace's
 * `node_modules` and `tsconfig.json`: a name's hover is what it would be in
 * any other file, as three.js's docs from `@types/three`.
 *
 * The server would also bring every typing aid the twins exist to keep out:
 * suggestions, signature help, squiggles, fixes, formatting. Its plugin,
 * `typeScriptPlugin.ts`, wraps the language service so that, for a file
 * being typed, each of those answers as if it had nothing to offer, and
 * only the hover, and the rest of what is not an aid, passes through. The
 * extension tells it which files are being typed with `configurePlugin`. */

import type { LanguageId } from './languages';

/** The plugin's package name, as package.json's `typescriptServerPlugins` and
 *  `configurePlugin` both name it. */
export const PLUGIN_NAME = 'transcribe-typescript-plugin';

/** The languages whose typing twins VS Code's TypeScript server reads. */
export const TYPESCRIPT_SERVED: readonly LanguageId[] = ['javascript', 'typescript'];

/** What the extension tells the plugin: the paths of the files being typed. */
export interface PluginConfig {
  typing: string[];
}

/** The plugin's config while the file at `path` is typed in `language`, or while nothing is. */
export function pluginConfig(typing: { language: LanguageId; path: string } | null): PluginConfig {
  return { typing: typing && TYPESCRIPT_SERVED.includes(typing.language) ? [typing.path] : [] };
}

/** The config the plugin was sent, leaving out anything that is not one. */
export function readPluginConfig(raw: unknown): PluginConfig {
  const typing = (raw as { typing?: unknown } | null)?.typing;
  return { typing: Array.isArray(typing) ? typing.filter((p): p is string => typeof p === 'string') : [] };
}

/** A path as the server compares it: forward slashes, and in one case where
 *  the file system ignores case. */
function comparable(path: string, caseSensitive: boolean): string {
  const slashed = path.replace(/\\/g, '/');
  return caseSensitive ? slashed : slashed.toLowerCase();
}

export function isTyping(config: PluginConfig, fileName: string, caseSensitive: boolean): boolean {
  const name = comparable(fileName, caseSensitive);
  return config.typing.some((p) => comparable(p, caseSensitive) === name);
}

/** Each language service method that is a typing aid, and what it answers in
 *  a file being typed: what it answers where it has nothing to offer. Every
 *  one takes the file's name first. */
export const AIDS_OFF: Readonly<Record<string, () => unknown>> = {
  // Squiggles: the check marks the one mistake that counts.
  getSyntacticDiagnostics: () => [],
  getSemanticDiagnostics: () => [],
  getSuggestionDiagnostics: () => [],
  // Typing for the learner, or telling them what comes next.
  getCompletionsAtPosition: () => undefined,
  getCompletionEntryDetails: () => undefined,
  getSignatureHelpItems: () => undefined,
  getDocCommentTemplateAtPosition: () => undefined,
  getJsxClosingTagAtPosition: () => undefined,
  getLinkedEditingRangeAtPosition: () => undefined,
  getPasteEdits: () => ({ edits: [] }),
  // Rewriting what was typed.
  getCodeFixesAtPosition: () => [],
  getApplicableRefactors: () => [],
  getEditsForRefactor: () => undefined,
  getFormattingEditsForDocument: () => [],
  getFormattingEditsForRange: () => [],
  getFormattingEditsAfterKeystroke: () => [],
  // Text the editor would show among what was typed.
  provideInlayHints: () => [],
  // Colour, which stays the grammar's, as the sample's is.
  getEncodedSemanticClassifications: () => ({ spans: [], endOfLineState: 0 }),
};

/** `service`, but answering for a file being typed, as `typing` tells, as
 *  `AIDS_OFF` says, in place of each aid. Every other method, the hover
 *  (`getQuickInfoAtPosition`) among them, is the service's own. */
export function withoutAids<S extends object>(service: S, typing: (fileName: string) => boolean): S {
  const wrapped = Object.create(null) as Record<string, unknown>;
  for (const [name, method] of Object.entries(service)) {
    const off = AIDS_OFF[name];
    wrapped[name] =
      typeof method !== 'function'
        ? method
        : off
          ? (...args: unknown[]) => (typeof args[0] === 'string' && typing(args[0]) ? off() : method.apply(service, args))
          : method.bind(service);
  }
  return wrapped as S;
}
