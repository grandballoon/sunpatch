/* PROTOTYPE. Runs in editor.p5js.org's own JavaScript world, where the
 * CodeMirror 6 EditorView lives. It reads the text, hears changes, and draws
 * the marks the panel sends. It decides nothing about the transcription.
 *
 * The page bundles its own copy of CodeMirror, so this script cannot import
 * it. Everything used here is reached from the live view: the view itself
 * hangs off its `.cm-content` element, and `view.constructor` is EditorView,
 * whose statics give the update listener facet and, through the effect that
 * `scrollIntoView` returns, StateEffect and so `appendConfig`. */

import {
  FROM_PAGE,
  TO_PAGE,
  type Diagnostics,
  type Marks,
  type PageMessage,
  type PanelMessage,
} from "./protocol";
import type { RawFile } from "./sketch-match";
import { attachHover, hideHover, hoverStats } from "./page-hover";

// The page's EditorView; untyped, since its types are not ours to import.
type View = any;

const diag: Diagnostics = {
  how: "",
  editors: 0,
  listenerEvents: 0,
  pollEvents: 0,
  reattaches: 0,
  reinstalls: 0,
  staleMarks: 0,
  drawnTicks: 0,
  drawnMistake: false,
  store: "",
  storeEvents: 0,
  hovers: 0,
  hoverCheck: "—",
  error: null,
};

let view: View = null;
let rev = 0;
let lastDoc: unknown = null;
let lastCursor = 0;
let listener: ((update: any) => void) | null = null;
let marks: Marks = { rev: -1, okLines: [], mistake: null };
let overlay: HTMLElement | null = null;

const post = (msg: PageMessage) =>
  window.postMessage({ tag: FROM_PAGE, msg }, location.origin);

function isView(v: any, el: Element): boolean {
  return (
    !!v &&
    typeof v.dispatch === "function" &&
    typeof v.coordsAtPos === "function" &&
    v.contentDOM === el &&
    !!v.state?.doc
  );
}

/** Every EditorView on the page, with the property path that reached it. */
function findViews(): { view: View; how: string }[] {
  const found: { view: View; how: string }[] = [];
  for (const el of document.querySelectorAll(".cm-content")) {
    const own = el as unknown as Record<string, any>;
    search: for (const key of Object.keys(own)) {
      const v = own[key];
      for (const [how, candidate] of [
        [key, v],
        [`${key}.view`, v?.view],
        [`${key}.root.view`, v?.root?.view],
      ] as const) {
        if (isView(candidate, el)) {
          found.push({ view: candidate, how });
          break search;
        }
      }
    }
  }
  return found;
}

// ---- The sketch's files -----------------------------------------------------
//
// CodeMirror holds only the open file. The editor keeps every file in its
// Redux store, `state.files`, which only React's <Provider> holds; it is
// reached from the fiber React hangs on each DOM element, up through its
// ancestors. The store has the open file's text only a second after typing
// stops, so that one file's text comes from CodeMirror instead, once
// CodeMirror shows it: after the selection changes, the store says which file
// is open before CodeMirror has swapped its text in.

let store: any = null;
let lastFiles: unknown = null;
let selectedId: string | null = null;
let docAtSelection: unknown = null;

function findStore(from: Element): any {
  for (let el: Element | null = from; el; el = el.parentElement) {
    const key = Object.keys(el).find(
      (k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"),
    );
    if (!key) continue;
    for (let fiber = (el as any)[key]; fiber; fiber = fiber.return) {
      const s = fiber.memoizedProps?.store;
      if (typeof s?.getState === "function" && Array.isArray(s.getState()?.files)) {
        diag.store = `${key.split("$")[0]} → <Provider store>`;
        return s;
      }
    }
    return null;
  }
  return null;
}

function attachStore() {
  if (store || !view) return;
  store = findStore(view.dom);
  if (!store) return;
  store.subscribe(() => {
    const files = store.getState().files;
    if (files === lastFiles) return;
    diag.storeEvents++;
    sendDoc("store");
  });
}

/** The live text is the open file's once CodeMirror has swapped it in. */
function isLive(): boolean {
  return view.state.doc !== docAtSelection;
}

function snapshot(): { files: RawFile[] | null; selectedId: string | null; live: boolean } {
  if (!store) return { files: null, selectedId: null, live: true };
  const raw: any[] = store.getState().files;
  lastFiles = raw;
  const selected = raw.find((f) => f.isSelectedFile);
  const id = selected ? String(selected.id ?? selected._id) : null;
  if (id !== selectedId) {
    // The first file seen open is already shown; a later one is not, until
    // CodeMirror's text changes.
    docAtSelection = selectedId === null ? null : view.state.doc;
    selectedId = id;
  }
  const live = isLive();
  const text = view.state.doc.toString();
  const files = raw.map(
    (f): RawFile => {
      const fid = String(f.id ?? f._id);
      return {
        id: fid,
        name: String(f.name),
        fileType: String(f.fileType ?? "file"),
        children: (f.children ?? []).map(String),
        content: live && fid === id ? text : String(f.content ?? ""),
        url: f.url || null,
      };
    },
  );
  return { files, selectedId: id, live };
}

function sendDoc(via: Extract<PageMessage, { kind: "doc" }>["via"]) {
  // A revision is of the text: the marks for it stay right while only the
  // cursor moves, so they are kept until the panel's next ones come.
  if (view.state.doc !== lastDoc) rev++;
  lastDoc = view.state.doc;
  lastCursor = view.state.selection.main.head;
  diag.hovers = hoverStats.shown;
  attachStore();
  post({
    kind: "doc",
    rev,
    text: view.state.doc.toString(),
    cursor: lastCursor,
    via,
    ...snapshot(),
    diag,
  });
}

function listenerInstalled(): boolean {
  return (
    !!listener &&
    view.state.facet(view.constructor.updateListener).includes(listener)
  );
}

function install() {
  const EditorView = view.constructor;
  const StateEffect = EditorView.scrollIntoView(0).constructor;
  listener = (update: any) => {
    if (update.docChanged) {
      hideHover();
      diag.listenerEvents++;
    }
    // Moving the cursor changes what is not typed yet, and so what is wrong.
    if (update.docChanged || update.selectionSet) sendDoc("listener");
    if (update.docChanged || update.viewportChanged || update.geometryChanged)
      draw();
  };
  view.dispatch({
    effects: StateEffect.appendConfig.of(
      EditorView.updateListener.of(listener),
    ),
  });
}

let detachHover: (() => void) | null = null;

function attach(): void {
  const views = findViews();
  diag.editors = views.length;
  if (views.length === 0) {
    view = null;
    post({ kind: "none", diag });
    return;
  }
  // The sketch editor is the biggest one; the console, if it is CodeMirror, is not.
  const best = views.reduce((a, b) =>
    b.view.dom.offsetHeight > a.view.dom.offsetHeight ? b : a,
  );
  if (best.view === view) return;
  if (view) diag.reattaches++;
  view = best.view;
  diag.how = best.how;
  overlay?.remove();
  overlay = null;
  try {
    install();
    diag.error = null;
  } catch (e) {
    diag.error = `install: ${String(e)}`;
  }
  view.scrollDOM.addEventListener("scroll", draw, { passive: true });
  detachHover?.();
  detachHover = attachHover(view, () => {
    diag.hovers = hoverStats.shown;
    diag.hoverCheck = hoverStats.check;
    post({ kind: "diag", diag });
  });
  sendDoc("attach");
  draw();
}

function poll() {
  if (!view || !view.dom.isConnected) {
    attach();
    if (!view) return;
  }
  try {
    if (!listenerInstalled()) {
      // setState replaces the whole configuration, our listener with it.
      diag.reinstalls++;
      install();
    }
  } catch (e) {
    diag.error = `reinstall: ${String(e)}`;
  }
  if (view.state.doc !== lastDoc || view.state.selection.main.head !== lastCursor) {
    if (view.state.doc !== lastDoc) hideHover();
    diag.pollEvents++;
    sendDoc("poll");
    draw();
  }
}

// ---- Marks ----------------------------------------------------------------

const style = document.createElement("style");
style.textContent = `
.tp-overlay { position: absolute; top: 0; left: 0; width: 0; height: 0; overflow: visible; pointer-events: none; z-index: 5; }
.tp-tick { position: absolute; width: 3px; background: #2e9d57; border-radius: 2px; opacity: .8; }
.tp-mistake { position: absolute; border-bottom: 2px wavy #e0443e; background: rgba(224, 68, 62, .15); }
.tp-message { position: absolute; font: 12px/1.4 system-ui, sans-serif; background: #e0443e; color: white; padding: 2px 6px; border-radius: 3px; white-space: nowrap; }
`;
document.head.append(style);

function offsetOf(doc: any, pos: { line: number; ch: number }): number {
  const line = doc.line(Math.min(pos.line + 1, doc.lines));
  return Math.min(line.from + pos.ch, line.to);
}

interface Box {
  cls: string;
  left: number;
  top: number;
  width?: number;
  height?: number;
  text?: string;
}

function draw() {
  if (!view) return;
  const current = view;
  current.requestMeasure({
    key: "transcribe-prototype",
    // CodeMirror swallows what a measure throws, so it is caught to be seen.
    read: (): Box[] | null => {
      try {
        return measure(current);
      } catch (e) {
        diag.error = `measure: ${String(e)}`;
        return null;
      }
    },
    write: (boxes: Box[] | null) => {
      try {
        paint(current, boxes);
      } catch (e) {
        diag.error = `paint: ${String(e)}`;
      }
    },
  });
}

function measure(current: View): Box[] | null {
  if (marks.rev !== rev) {
    // Marks for an older text: wait for the panel's next ones.
    return null;
  }
  const doc = current.state.doc;
  const scroller: HTMLElement = current.scrollDOM;
  const rect = scroller.getBoundingClientRect();
  const baseX = rect.left - scroller.scrollLeft;
  const baseY = rect.top - scroller.scrollTop;
  const contentLeft = current.contentDOM.getBoundingClientRect().left - baseX;
  const { from: vFrom, to: vTo } = current.viewport;
  const boxes: Box[] = [];
  for (const n of marks.okLines) {
    if (n + 1 > doc.lines) continue;
    const line = doc.line(n + 1);
    if (line.to < vFrom || line.from > vTo) continue;
    const c = current.coordsAtPos(line.from, 1);
    if (!c) continue;
    boxes.push({
      cls: "tp-tick",
      left: contentLeft - 2,
      top: c.top - baseY,
      height: c.bottom - c.top,
    });
  }
  const m = marks.mistake;
  if (m) {
    const from = offsetOf(doc, m.start);
    let to = offsetOf(doc, m.end);
    const fromLine = doc.lineAt(from);
    to = Math.min(Math.max(to, from), fromLine.to);
    const a = current.coordsAtPos(from, 1);
    const b = to > from ? current.coordsAtPos(to, -1) : null;
    if (a) {
      const width = b ? Math.max(b.right - a.left, 6) : 8;
      boxes.push({
        cls: "tp-mistake",
        left: a.left - baseX,
        top: a.top - baseY,
        width,
        height: a.bottom - a.top,
      });
      boxes.push({
        cls: "tp-message",
        left: a.left - baseX,
        top: a.bottom - baseY + 3,
        text: m.message,
      });
    }
  }
  return boxes;
}

function paint(current: View, boxes: Box[] | null) {
  if (boxes === null) {
    // The old marks stay until the new ones come, rather than flicker.
    if (marks.rev >= 0) diag.staleMarks++;
    return;
  }
  if (!overlay || !overlay.isConnected) {
    overlay = document.createElement("div");
    overlay.className = "tp-overlay";
    current.scrollDOM.append(overlay);
  }
  overlay.replaceChildren(
    ...boxes.map((b) => {
      const el = document.createElement("div");
      el.className = b.cls;
      el.style.left = `${b.left}px`;
      el.style.top = `${b.top}px`;
      if (b.width !== undefined) el.style.width = `${b.width}px`;
      if (b.height !== undefined) el.style.height = `${b.height}px`;
      if (b.text) el.textContent = b.text;
      return el;
    }),
  );
  diag.drawnTicks = boxes.filter((b) => b.cls === "tp-tick").length;
  diag.drawnMistake = boxes.some((b) => b.cls === "tp-mistake");
}

// ---- Wiring -----------------------------------------------------------------

window.addEventListener("message", (event) => {
  if (event.source !== window || event.data?.tag !== TO_PAGE) return;
  const msg = event.data.msg as PanelMessage;
  if (msg.kind === "hello") {
    if (view) sendDoc("hello");
    else post({ kind: "none", diag });
  } else if (msg.kind === "marks") {
    marks = msg.marks;
    draw();
  }
});

attach();
setInterval(poll, 300);
