/* PROTOTYPE. The messages between the page script and the side panel. */

import type { RawFile } from './sketch-match';

export interface Diagnostics {
  /** How the EditorView was reached from `.cm-content`, as a property path. */
  how: string;
  editors: number;
  listenerEvents: number;
  pollEvents: number;
  reattaches: number;
  reinstalls: number;
  staleMarks: number;
  drawnTicks: number;
  drawnMistake: boolean;
  /** How the editor's Redux store was reached, or '' when it was not. */
  store: string;
  storeEvents: number;
  /** How many documentation pop-ups have been shown. */
  hovers: number;
  /** Whether the last pop-up's first line could be seen, or what covered it. */
  hoverCheck: string;
  error: string | null;
}

export type PageMessage =
  | {
      kind: 'doc';
      rev: number;
      /** The text CodeMirror shows. */
      text: string;
      /** Where the cursor is in `text`: what follows it may not be typed yet. */
      cursor: number;
      via: 'listener' | 'poll' | 'attach' | 'hello' | 'store';
      /** Every file and folder of the sketch open in the editor, or null when its store was not found. */
      files: RawFile[] | null;
      selectedId: string | null;
      /** Whether CodeMirror shows the selected file yet, and so `text` is its text. */
      live: boolean;
      diag: Diagnostics;
    }
  | { kind: 'none'; diag: Diagnostics }
  /** Only the diagnostics changed. */
  | { kind: 'diag'; diag: Diagnostics };

export interface Marks {
  rev: number;
  okLines: number[];
  mistake: { start: { line: number; ch: number }; end: { line: number; ch: number }; message: string } | null;
}

export type PanelMessage = { kind: 'hello' } | { kind: 'marks'; marks: Marks };

export const FROM_PAGE = 'transcribe-prototype:page';
export const TO_PAGE = 'transcribe-prototype:ext';
