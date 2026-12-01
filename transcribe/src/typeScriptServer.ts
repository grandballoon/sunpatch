/* Tells the TypeScript server plugin (typeScriptPlugin.ts) which file is
 * being typed. Shell: it sends core/typeScriptPlugin.ts's config through
 * VS Code's TypeScript extension, whose API passes it to the plugin, and
 * keeps that extension asleep until a JavaScript or TypeScript file is
 * typed. */

import * as vscode from 'vscode';

import { PLUGIN_NAME, type PluginConfig } from './core/typeScriptPlugin';

const TYPESCRIPT_EXTENSION = 'vscode.typescript-language-features';

interface TypeScriptApi {
  configurePlugin(pluginId: string, configuration: unknown): void;
}

export class TypeScriptServer {
  private sent = JSON.stringify({ typing: [] } satisfies PluginConfig);

  /** Sends `config` to the plugin, unless it was the last one sent. Without
   *  VS Code's TypeScript extension there is no server, and nothing to tell. */
  async configure(config: PluginConfig): Promise<void> {
    const json = JSON.stringify(config);
    if (json === this.sent) return;
    const extension = vscode.extensions.getExtension<{ getAPI(version: 0): TypeScriptApi | undefined }>(TYPESCRIPT_EXTENSION);
    if (!extension) return;
    const api = (await extension.activate()).getAPI(0);
    if (!api) return;
    // The extension keeps it, and sends it again whenever its server restarts.
    api.configurePlugin(PLUGIN_NAME, config);
    this.sent = json;
  }
}
