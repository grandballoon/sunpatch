/* PROTOTYPE. The side panel: the shell around the pure comparisons in
 * src/core and sketch-match.ts. It keeps the latest state of the editor and
 * of the sketch being copied, shows how they compare, and sends the open
 * file's marks back to the page as data.
 *
 * Two modes:
 *  - a sketch: any public sketch in the p5.js web editor or at
 *    openprocessing.org, compared with every file of the sketch open in the
 *    editor. It is chosen by a link, from a user's sketchbook in the editor,
 *    or as the sketch the tab shows, which the panel then swaps for a blank
 *    sketch to copy it into;
 *  - a sample: one of transcribe's own p5.js samples, compared with the open
 *    file alone. */

import { languageOf } from '../src/core/languages';
import { transcriptionView, type TranscriptionView } from '../src/core/view';
import type { Diagnostics, Marks, PageMessage, PanelMessage } from './protocol';
import samples from './samples.generated.json';
import { openProcessingError, openProcessingRequests, openProcessingSketch, TOKEN_PAGE } from './openprocessing';
import { compareSketch, fileKind, projectUrl, sketchFiles, type FileStatus, type RawFile } from './sketch-match';
import { readCopying, type Copying } from './copying';
import { addPin, findPin, pinOf, pinUrl, readPins, removePin, type Pin } from './pins';
import {
  BLANK_SKETCH_URL,
  byline,
  filterSketches,
  isSketch,
  linkUrl,
  parseLink,
  parseUser,
  projectSketch,
  showsSketch,
  sketchbook,
  sketchbookUrl,
  type Sketch,
  type SketchLink,
} from './sketchbook';

const PASTE = '__paste__';
const javascript = languageOf('sketch.js')!;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>('sample');
const paste = $<HTMLTextAreaElement>('paste');
const linkInput = $<HTMLInputElement>('link');
/** Pins, sketchbooks, links and samples: open while nothing is being copied,
 *  and folded away, but a click from open, while something is. */
const chooser = $<HTMLDetailsElement>('choose');

const userInput = $<HTMLInputElement>('user');
const filterInput = $<HTMLInputElement>('filter');

/** How many of a sketchbook's sketches are listed at once; the filter finds the rest. */
const LISTED = 60;

let tabId: number | null = null;
/** The URL the editor tab shows, which says whether it shows a sketch to copy. */
let tabUrl: string | null = null;
/** The sketchbook browsed, and whose it is. */
let book: { user: string; sketches: Sketch[] } | null = null;
/** Sketches kept to copy later, as chrome.storage holds them. */
let pins: Pin[] = [];
/** Why the last pin failed, or that one is being made. */
let pinStatus = '';
/** The reader's own token for the OpenProcessing API, which wants one on every request. */
let openProcessingToken = '';
/** What to do again once a token is saved: set while OpenProcessing wants one. */
let wantsToken: (() => void) | null = null;
let doc: Extract<PageMessage, { kind: 'doc' }> | null = null;
let diag: Diagnostics | null = null;
let lastVia = '';
let target: Sketch | null = null;
let targetNote = '';
/** The file whose detail is shown, chosen in the list; else the open one. */
let focusPath: string | null = null;

select.append(
  new Option('Choose a local sample…', ''),
  ...samples.map((s: { path: string }) => new Option(s.path, s.path)),
  new Option('Paste a sample…', PASTE),
);

function sampleText(): string | null {
  if (select.value === PASTE) return paste.value || null;
  return samples.find((s: { path: string }) => s.path === select.value)?.text ?? null;
}

/** What is being copied, as it is kept in storage. */
function copying(): Copying | null {
  if (target) return { kind: 'sketch', sketch: target, from: targetNote };
  if (select.value === PASTE) return paste.value ? { kind: 'paste', text: paste.value } : null;
  return select.value ? { kind: 'sample', path: select.value } : null;
}

/** Keeps what is being copied, so closing the panel and opening it again goes on with it. */
function saveCopying() {
  const c = copying();
  if (c) chrome.storage.local.set({ copying: c });
  else chrome.storage.local.remove('copying');
}

/** Goes on with what storage says was being copied. */
function restoreCopying(c: Copying | null) {
  target = c?.kind === 'sketch' ? c.sketch : null;
  targetNote = c?.kind === 'sketch' ? c.from : '';
  select.value = c?.kind === 'sample' ? c.path : c?.kind === 'paste' ? PASTE : '';
  // A sample no longer among the samples is nothing to copy.
  if (select.selectedIndex < 0) select.value = '';
  paste.value = c?.kind === 'paste' ? c.text : '';
  chooser.open = copying() === null;
}

function send(msg: PanelMessage) {
  if (tabId !== null) chrome.tabs.sendMessage(tabId, msg).catch(() => {});
}

function marksFor(view: TranscriptionView | null): Marks {
  return { rev: doc?.rev ?? -1, okLines: view?.okLines ?? [], mistake: view?.mistake ?? null };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function showMessage(text: string, cls = '') {
  const message = $('message');
  message.className = cls;
  message.textContent = text;
}

function showLines(view: TranscriptionView | null) {
  const lines = $('lines');
  if (!view) {
    lines.replaceChildren();
    return;
  }
  lines.replaceChildren(
    ...view.lines.map((line, i) =>
      el('li', { className: line.state + (i === view.currentLine && view.state === 'error' ? ' error' : '') }, line.text),
    ),
  );
  lines.children[view.currentLine ?? -1]?.scrollIntoView({ block: 'nearest' });
}

const ICONS: Record<FileStatus['state'], string> = {
  done: '✓',
  typing: '…',
  error: '✗',
  empty: '○',
  missing: '+',
  extra: '−',
};

function renderSketch(t: Sketch) {
  $('target').textContent = `Copying “${t.name}” ${byline(t)}`;
  if (showsSketch(tabUrl, t)) {
    // Compared with itself, every file would match.
    showMessage('This tab shows the sketch you are copying. Open a blank sketch to copy it into.');
    $('blank-hint').hidden = false;
    $('files').replaceChildren();
    $('detail').replaceChildren();
    showLines(null);
    send({ kind: 'marks', marks: marksFor(null) });
    return;
  }
  const ownRaw: RawFile[] | null = doc?.files ?? null;
  if (!doc || !ownRaw) {
    showMessage(doc ? 'Could not read the files of the sketch open in the editor.' : 'Open a sketch at editor.p5js.org.');
    $('files').replaceChildren();
    $('detail').replaceChildren();
    showLines(null);
    return;
  }
  const own = sketchFiles(ownRaw);
  const openPath = own.find((f) => f.id === doc!.selectedId)?.path ?? null;
  // The open file's text is CodeMirror's, and its cursor with it, once it is live.
  const cursor = doc.live && openPath !== null ? { path: openPath, offset: doc.cursor } : null;
  const status = compareSketch(t.files, own, cursor);
  showMessage(status.summary, status.done ? 'done' : '');
  $('progress').style.width = `${Math.round((status.matched / Math.max(status.total, 1)) * 100)}%`;

  const shownPath = focusPath && status.files.some((f) => f.path === focusPath) ? focusPath : openPath;
  $('files').replaceChildren(
    ...status.files.map((f) => {
      const row = el(
        'li',
        { className: `file ${f.state}${f.path === shownPath ? ' focused' : ''}`, title: f.message },
        el('span', { className: 'icon' }, ICONS[f.state]),
        el('span', { className: 'path' }, f.path + (f.path === openPath ? ' (open)' : '')),
        el('span', { className: 'note' }, f.state === 'typing' ? `${Math.round(f.progress * 100)}%` : f.kind === 'upload' ? 'upload' : ''),
      );
      row.addEventListener('click', () => {
        focusPath = f.path === focusPath ? null : f.path;
        render();
      });
      return row;
    }),
  );

  // The detail of the file shown: what to do with it, and for a program its lines.
  const shown = status.files.find((f) => f.path === shownPath) ?? null;
  const want = t.files.find((f) => f.path === shownPath) ?? null;
  const detail = $('detail');
  detail.replaceChildren();
  if (!shown) {
    detail.append(el('p', {}, openPath ? `${openPath} is not in the sketch you are copying.` : 'Choose a file.'));
  } else {
    detail.append(el('p', { className: shown.state === 'error' || shown.state === 'extra' ? 'error' : '' }, `${shown.path}: ${shown.message}`));
    if (want && fileKind(want) === 'text') {
      const copy = el('button', {}, 'Copy its text');
      copy.addEventListener('click', () => navigator.clipboard.writeText(want.content).then(() => (copy.textContent = 'Copied')));
      detail.append(copy, el('pre', {}, want.content));
    } else if (want?.url) {
      detail.append(el('a', { href: want.url, target: '_blank', rel: 'noreferrer' }, 'Download it to upload'));
    }
  }
  showLines(shown?.view ?? null);

  // Marks go to the open file, once CodeMirror shows it, if it is a program to type.
  const openStatus = status.files.find((f) => f.path === openPath);
  send({ kind: 'marks', marks: marksFor(doc.live ? (openStatus?.view ?? null) : null) });
}

function renderSample() {
  const sample = sampleText();
  $('target').textContent = sample === null ? '' : select.value === PASTE ? 'Typing the pasted sample' : `Typing the sample ${select.value}`;
  $('files').replaceChildren();
  $('detail').replaceChildren();
  if (!doc) {
    showMessage('Open a sketch at editor.p5js.org.');
    showLines(null);
  } else if (sample === null) {
    showMessage('Paste a link to a sketch, or choose a local sample.');
    showLines(null);
    send({ kind: 'marks', marks: marksFor(null) });
  } else {
    const view = transcriptionView(javascript, sample, doc.text, doc.cursor);
    showMessage(view.message, view.state === 'error' ? 'error' : view.state === 'done' ? 'done' : '');
    $('progress').style.width = `${Math.round(view.progress * 100)}%`;
    showLines(view);
    send({ kind: 'marks', marks: marksFor(view) });
  }
}

function renderDiagnostics() {
  const rows: [string, string][] = [
    ['tab', String(tabId ?? '—')],
    ['target', targetNote || '—'],
    ['last change via', lastVia || '—'],
    ['rev', String(doc?.rev ?? '—')],
    ['open file id', doc?.selectedId ?? '—'],
    ['editor shows it', String(doc?.live ?? '—')],
    ['files in store', String(doc?.files?.length ?? '—')],
  ];
  if (diag) {
    rows.push(
      ['view found via', diag.how || '—'],
      ['store found via', diag.store || 'not found'],
      ['store events', String(diag.storeEvents)],
      ['doc pop-ups shown', String(diag.hovers)],
      ['last pop-up', diag.hoverCheck],
      ['editors on page', String(diag.editors)],
      ['listener events', String(diag.listenerEvents)],
      ['poll events', String(diag.pollEvents)],
      ['re-attaches', String(diag.reattaches)],
      ['reinstalls', String(diag.reinstalls)],
      ['stale mark draws', String(diag.staleMarks)],
      ['ticks drawn', String(diag.drawnTicks)],
      ['mistake drawn', String(diag.drawnMistake)],
      ['error', diag.error ?? 'none'],
    );
  }
  $('diag').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
}

function renderBook() {
  const list = $('sketches');
  filterInput.hidden = !book;
  if (!book) {
    list.replaceChildren();
    return;
  }
  const found = filterSketches(book.sketches, filterInput.value);
  const rows = found.slice(0, LISTED).map((s) => {
    const row = el(
      'li',
      { title: `${s.files.length} files` },
      el('span', { className: 'name' }, s.name),
      el('span', { className: 'note' }, s.updatedAt.slice(0, 10)),
    );
    row.addEventListener('click', () => choose(s, `from ${book!.user}'s sketchbook`));
    return row;
  });
  const more = found.length - rows.length;
  list.replaceChildren(
    ...rows,
    ...(found.length === 0 ? [el('li', { className: 'none' }, 'No sketch has that name.')] : []),
    ...(more > 0 ? [el('li', { className: 'none' }, `and ${more} more: filter to find them`)] : []),
  );
}

function renderPins() {
  const rows = pins.map((p) => {
    const unpin = el('button', { className: 'quiet unpin', title: 'Unpin', ariaLabel: `Unpin ${p.name}` }, '×');
    unpin.addEventListener('click', (e) => {
      e.stopPropagation();
      savePins(removePin(pins, p));
    });
    const current = target !== null && isSketch(p, target);
    const row = el(
      'li',
      { title: pinUrl(p), className: current ? 'current' : '' },
      el('span', { className: 'name' }, p.name),
      el('span', { className: 'note' }, current ? 'copying' : p.site === 'openprocessing' ? 'OpenProcessing' : p.user),
      unpin,
    );
    row.addEventListener('click', () => loadLink(pinUrl(p)));
    return row;
  });
  $('pins-box').hidden = rows.length === 0;
  $('pins').replaceChildren(...rows);
}

/** The sketch the tab shows, whether or not it is the one being copied. */
function tabLink(): SketchLink | null {
  return tabUrl ? parseLink(tabUrl) : null;
}

/** The sketch the tab shows, when it shows one and it is not the one being copied. */
function tabSketchLink(): SketchLink | null {
  const link = tabLink();
  if (!link || (target && showsSketch(tabUrl, target))) return null;
  return link;
}

function render() {
  paste.hidden = select.value !== PASTE;
  const active = copying() !== null;
  chooser.classList.toggle('idle', !active);
  if (!active) chooser.open = true;
  $('clear').hidden = !active;
  $('blank').hidden = target === null;
  $('blank-hint').hidden = true;
  $('copy-tab').hidden = target !== null || tabSketchLink() === null;
  const link = tabLink();
  const pin = $<HTMLButtonElement>('pin');
  pin.hidden = link === null;
  pin.disabled = pinStatus === PINNING;
  pin.textContent = pinStatus === PINNING ? PINNING : link && findPin(pins, link) ? 'Unpin this sketch' : 'Pin this sketch';
  $('pin-status').textContent = pinStatus === PINNING ? '' : pinStatus;
  $('token-box').hidden = wantsToken === null;
  renderBook();
  renderPins();
  if (target) renderSketch(target);
  else renderSample();
  renderDiagnostics();
}

function choose(sketch: Sketch, from: string) {
  target = sketch;
  targetNote = `${sketch.files.length} files ${from}`;
  focusPath = null;
  select.value = '';
  paste.value = '';
  chooser.open = false;
  saveCopying();
  render();
}

/** Thrown when OpenProcessing wants a token the panel does not have, or did not accept. */
class TokenWanted extends Error {}

/** A public sketch, files and all, as the editor or OpenProcessing serves it. */
async function fetchSketch(link: SketchLink): Promise<Sketch> {
  if (link.site === 'openprocessing') return fetchOpenProcessing(link.id);
  const res = await fetch(projectUrl(link), { credentials: 'omit' });
  if (!res.ok) throw new Error(res.status === 403 ? 'it is private' : res.status === 404 ? 'it was not found' : `HTTP ${res.status}`);
  return projectSketch(link.user, await res.json());
}

async function fetchOpenProcessing(id: string): Promise<Sketch> {
  if (!openProcessingToken) throw new TokenWanted('OpenProcessing wants an API token of your own');
  const get = async (url: string) => {
    const res = await fetch(url, { credentials: 'omit', headers: { Authorization: `Bearer ${openProcessingToken}` } });
    if (res.status === 401) throw new TokenWanted(openProcessingError(401));
    if (!res.ok) throw new Error(openProcessingError(res.status));
    return res.json();
  };
  const urls = openProcessingRequests(id);
  // One after another, so a refusal stops the rest from spending the minute's 40.
  const details = await get(urls.details);
  const code = await get(urls.code);
  const files = await get(urls.files);
  const sketch = openProcessingSketch(id, { details, code, files });
  if ('error' in sketch) throw new Error(sketch.error);
  return sketch;
}

/** Why a fetch failed, said for the reader; if OpenProcessing wants a token,
 *  asks for one, and does `again` once it is saved. */
function failure(e: unknown, again: () => void): string {
  if (e instanceof TokenWanted) wantsToken = again;
  return e instanceof Error ? e.message : String(e);
}

const PINNING = 'Pinning…';

function savePins(next: Pin[]) {
  pins = next;
  chrome.storage.local.set({ pins });
  render();
}

/** Pins the sketch the tab shows, or unpins it if it is pinned. Pinning
 *  fetches the sketch for its name, and to be sure it can be copied later,
 *  but does not start copying it. */
async function togglePin() {
  const link = tabLink();
  if (!link) return;
  const pinned = findPin(pins, link);
  if (pinned) {
    pinStatus = '';
    savePins(removePin(pins, pinned));
    return;
  }
  pinStatus = PINNING;
  render();
  try {
    const sketch = await fetchSketch(link);
    pinStatus = '';
    savePins(addPin(pins, pinOf(sketch, new Date().toISOString())));
  } catch (e) {
    pinStatus = `Could not pin the sketch: ${failure(e, togglePin)}.`;
    render();
  }
}

/** Loads the sketch a link points to, and copies it. */
async function loadLink(text = linkInput.value) {
  const link = parseLink(text);
  if (!link) {
    targetNote = 'not a link to a sketch';
    showMessage('That is not a link to a sketch at editor.p5js.org or openprocessing.org.', 'error');
    renderDiagnostics();
    return;
  }
  targetNote = `fetching ${linkUrl(link)}`;
  showMessage('Loading the sketch…');
  try {
    choose(await fetchSketch(link), `from ${linkUrl(link)}`);
  } catch (e) {
    targetNote = `failed: ${String(e)}`;
    showMessage(`Could not load the sketch: ${failure(e, () => loadLink(text))}.`, 'error');
    render();
  }
}

async function loadBook() {
  const user = parseUser(userInput.value);
  const status = $('book-status');
  if (!user) {
    status.textContent = 'Type a username, or a link to someone’s sketches.';
    return;
  }
  status.textContent = `Loading ${user}’s sketches…`;
  try {
    const res = await fetch(sketchbookUrl(user), { credentials: 'omit' });
    if (!res.ok) throw new Error(res.status === 404 ? `there is no user ${user}` : `HTTP ${res.status}`);
    book = { user, sketches: sketchbook(user, await res.json()) };
    status.textContent = `${book.sketches.length} public sketches by ${user}.`;
    filterInput.value = '';
  } catch (e) {
    book = null;
    status.textContent = `Could not load the sketches: ${e instanceof Error ? e.message : String(e)}.`;
  }
  render();
  if (book) filterInput.focus();
}

/** The editor tab, swapped for a blank sketch to copy into. The panel stays
 *  open, and keeps the sketch being copied, while the tab loads. */
function openBlank() {
  if (tabId === null) return;
  doc = null;
  chrome.tabs.update(tabId, { url: BLANK_SKETCH_URL });
}

/** Copies the sketch the tab shows: loads it, then swaps the tab for a blank sketch. */
async function copyTab() {
  const link = tabSketchLink();
  if (!link) return;
  await loadLink(linkUrl(link));
  if (target && isSketch(link, target)) openBlank();
}

function setTabUrl(url: string | undefined) {
  if (url === undefined || url === tabUrl) return;
  tabUrl = url;
  if (pinStatus !== PINNING) pinStatus = '';
  render();
}

chrome.runtime.onMessage.addListener((msg: PageMessage, sender: { tab?: { id?: number; url?: string } }) => {
  if (sender.tab?.id !== undefined) tabId = sender.tab.id;
  if (sender.tab?.url !== undefined && sender.tab.url !== tabUrl) tabUrl = sender.tab.url;
  diag = msg.diag;
  if (msg.kind === 'diag') {
    renderDiagnostics();
    return;
  }
  if (msg.kind === 'doc') {
    doc = msg;
    lastVia = msg.via;
  } else {
    doc = null;
  }
  render();
});

select.addEventListener('change', () => {
  // A sample is copied in place of any sketch.
  target = null;
  targetNote = '';
  if (select.value && select.value !== PASTE) chooser.open = false;
  saveCopying();
  render();
});
paste.addEventListener('input', () => {
  saveCopying();
  render();
});
$('load').addEventListener('click', () => loadLink());
linkInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadLink();
});
$('show').addEventListener('click', loadBook);
userInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadBook();
});
filterInput.addEventListener('input', renderBook);
$('copy-tab').addEventListener('click', copyTab);
$('pin').addEventListener('click', togglePin);
$('blank').addEventListener('click', openBlank);
$('blank-hint').addEventListener('click', openBlank);
$<HTMLAnchorElement>('token-page').href = TOKEN_PAGE;
function saveToken() {
  const token = $<HTMLInputElement>('token').value.trim();
  if (!token) return;
  openProcessingToken = token;
  chrome.storage.local.set({ openProcessingToken: token });
  $<HTMLInputElement>('token').value = '';
  const again = wantsToken;
  wantsToken = null;
  render();
  again?.();
}
$('token-save').addEventListener('click', saveToken);
$('token').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveToken();
});
$('clear').addEventListener('click', () => {
  restoreCopying(null);
  linkInput.value = '';
  saveCopying();
  render();
});

chrome.storage.local.get(['pins', 'copying', 'openProcessingToken']).then((stored: { pins?: unknown; copying?: unknown; openProcessingToken?: unknown }) => {
  pins = readPins(stored.pins);
  openProcessingToken = typeof stored.openProcessingToken === 'string' ? stored.openProcessingToken : '';
  restoreCopying(readCopying(stored.copying));
  render();
});
// Another window's panel may pin or unpin too.
chrome.storage.onChanged.addListener((changes: Record<string, { newValue?: unknown }>, area: string) => {
  if (area !== 'local' || !changes.pins) return;
  pins = readPins(changes.pins.newValue);
  render();
});

// Ask the editor tab for its state, since it may have changed while the panel was closed.
// Chrome gives the panel a tab's URL only for editor.p5js.org and openprocessing.org, the hosts it may reach.
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]: { id?: number; url?: string }[]) => {
  if (tab?.id === undefined) return;
  tabId = tab.id;
  setTabUrl(tab.url);
  send({ kind: 'hello' });
});
chrome.tabs.onActivated.addListener(({ tabId: id }: { tabId: number }) => {
  tabId = id;
  tabUrl = null;
  doc = null;
  diag = null;
  chrome.tabs.get(id).then((tab: { url?: string }) => setTabUrl(tab.url)).catch(() => {});
  render();
  send({ kind: 'hello' });
});
chrome.tabs.onUpdated.addListener((id: number, change: { url?: string }) => {
  if (id === tabId) setTabUrl(change.url);
});

render();
