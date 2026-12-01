/* The TypeScript server plugin. Shell: VS Code's TypeScript server loads it
 * (see `typescriptServerPlugins` in package.json); it keeps the config the
 * extension sends, and gives the server core/typeScriptPlugin.ts's
 * `withoutAids` in place of its language service. It decides nothing.
 *
 * It is built on its own, into node_modules/transcribe-typescript-plugin/,
 * since the server finds a plugin as a package beside the extension. */

import type * as ts from 'typescript/lib/tsserverlibrary';

import { isTyping, readPluginConfig, withoutAids, type PluginConfig } from './core/typeScriptPlugin';

declare const module: { exports: unknown };

function init(): ts.server.PluginModule {
  let config: PluginConfig = { typing: [] };
  return {
    create(info) {
      // A config sent before the plugin was loaded comes as the plugin's own.
      if (info.config && 'typing' in info.config) config = readPluginConfig(info.config);
      const caseSensitive = info.project.useCaseSensitiveFileNames();
      return withoutAids(info.languageService, (fileName) => isTyping(config, fileName, caseSensitive));
    },
    // A config sent once the plugin is loaded. The extension sends it before
    // it gives the file its typing language, so the server never reads that
    // file with its aids on.
    onConfigurationChanged(raw: unknown) {
      config = readPluginConfig(raw);
    },
  };
}

module.exports = init;
