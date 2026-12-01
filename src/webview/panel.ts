/* The sidebar's page. It draws each PanelState the extension sends and posts
 * back what the learner clicks; the only things it keeps of its own are the
 * search typed into the picker and the boxes ticked in a folder's list,
 * until the learner starts it. A whole state builds the sample's lines;
 * while it is typed, progress updates only change their states, so typing
 * never rebuilds the page or loses its scroll.
 */

import type { PanelRequest, PanelState, PanelUpdate, SampleProgress } from '../core/panel';
import type { FolderEntry } from '../core/queue';
import { groupPath, searchSamples } from '../core/samples';
import type { SampleLine } from '../core/view';

declare function acquireVsCodeApi(): {
  postMessage(message: PanelRequest): void;
  getState(): { query?: string } | undefined;
  setState(state: { query: string }): void;
};

const vscode = acquireVsCodeApi();
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const els = {
  picker: $('picker'),
  backToSample: $<HTMLButtonElement>('back-to-sample'),
  search: $<HTMLInputElement>('search'),
  list: $('list'),
  chooseFile: $<HTMLButtonElement>('choose-file'),
  sample: $('sample'),
  crumb: $('crumb'),
  title: $('title'),
  status: $('status'),
  message: $('message'),
  meterFill: $('meter-fill'),
  run: $<HTMLButtonElement>('run'),
  nextFile: $<HTMLButtonElement>('next-file'),
  code: $('code'),
  queue: $('queue'),
  queuePrevious: $<HTMLButtonElement>('queue-previous'),
  queueWhere: $<HTMLButtonElement>('queue-where'),
  queueNext: $<HTMLButtonElement>('queue-next'),
  queueEnd: $<HTMLButtonElement>('queue-end'),
  folder: $('folder'),
  folderCrumb: $('folder-crumb'),
  folderTitle: $('folder-title'),
  folderHint: $('folder-hint'),
  folderList: $('folder-list'),
  folderSummary: $('folder-summary'),
  folderStart: $<HTMLButtonElement>('folder-start'),
  folderCancel: $<HTMLButtonElement>('folder-cancel'),
  tickAll: $<HTMLButtonElement>('tick-all'),
  tickNone: $<HTMLButtonElement>('tick-none'),
};

let state: PanelState | null = null;
els.search.value = vscode.getState()?.query ?? '';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---- The picker ----

function renderPicker(s: Extract<PanelState, { mode: 'picker' }>): void {
  els.backToSample.hidden = s.current === null;
  if (s.current) els.backToSample.textContent = `← Back to ${s.current.title}`;
  els.search.parentElement!.hidden = s.empty !== null;

  if (s.empty === 'no-workspace') {
    els.list.replaceChildren(el('p', 'empty', 'Open a folder to keep what you type in it.'));
    return;
  }
  if (s.empty === 'no-samples') {
    const p = el('p', 'empty');
    p.append('No programs in ', el('code', '', `${s.samplesFolder}/`), ' yet. Add some there, or ');
    const settings = el('button', 'link', 'choose another folder');
    settings.type = 'button';
    settings.addEventListener('click', () => vscode.postMessage({ type: 'openSettings' }));
    p.append(settings, '.');
    els.list.replaceChildren(p);
    return;
  }
  const shown = searchSamples(s.groups, els.search.value);
  if (shown.length === 0) {
    els.list.replaceChildren(el('p', 'empty', 'No samples match your search.'));
    return;
  }
  els.list.replaceChildren(
    ...shown.map((group) => {
      const section = el('section');
      const heading = el('h3');
      const folderButton = el('button', 'folder-button', 'Transcribe folder…');
      folderButton.type = 'button';
      folderButton.dataset.folder = groupPath(s.samplesFolder, group.folder);
      folderButton.title = `Choose which of ${folderButton.dataset.folder}’s files to type, and copy the rest`;
      heading.append(el('span', 'heading-text', group.folder || s.samplesFolder), folderButton);
      section.append(heading);
      const list = el('ol');
      list.append(
        ...group.samples.map((sample) => {
          const button = el('button', 'pick');
          button.type = 'button';
          button.dataset.path = sample.path;
          if (s.current?.path === sample.path) button.setAttribute('aria-current', 'true');
          button.append(el('span', 'pick-title', sample.title), el('span', 'pick-detail', sample.detail));
          button.title = sample.detail ? `${sample.title}: ${sample.detail}` : sample.title;
          const row = el('li');
          row.append(button);
          return row;
        }),
      );
      section.append(list);
      return section;
    }),
  );
}

els.search.addEventListener('input', () => {
  vscode.setState({ query: els.search.value });
  if (state?.mode === 'picker') renderPicker(state);
});
els.search.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const first = els.list.querySelector<HTMLButtonElement>('.pick');
  if (first) vscode.postMessage({ type: 'choose', path: first.dataset.path! });
});
els.list.addEventListener('click', (e) => {
  const folder = (e.target as HTMLElement).closest<HTMLButtonElement>('.folder-button');
  if (folder) {
    vscode.postMessage({ type: 'setupFolder', path: folder.dataset.folder! });
    return;
  }
  const pick = (e.target as HTMLElement).closest<HTMLButtonElement>('.pick');
  if (pick) vscode.postMessage({ type: 'choose', path: pick.dataset.path! });
});
els.backToSample.addEventListener('click', () => vscode.postMessage({ type: 'showSample' }));
els.chooseFile.addEventListener('click', () => vscode.postMessage({ type: 'chooseFile' }));

// ---- A folder's files ----

type FolderState = Extract<PanelState, { mode: 'folder' }>;

/** The boxes ticked, by path; kept while the same folder's list is shown. */
let ticked = new Set<string>();

/** What is to happen to an entry, as its tag says. */
function tag(entry: FolderEntry, typed: boolean): string {
  if (typed) return entry.typed === 'done' ? 'typed' : entry.typed === 'started' ? 'started' : '';
  return entry.typed === 'none' ? 'copied' : entry.program ? 'kept as it is' : 'already there';
}

function renderFolder(s: FolderState, fresh: boolean): void {
  const parts = s.folder.split('/');
  els.folderCrumb.textContent = parts.slice(0, -1).join('/');
  els.folderCrumb.hidden = parts.length < 2;
  els.folderTitle.textContent = parts.at(-1)!;
  els.folderHint.replaceChildren(
    'Tick the files to type. The rest are copied into ',
    el('code', '', `${s.typingFolder.replace(/\/+$/, '')}/`),
    ' as they are. Nothing already there is written over.',
  );
  const programs = s.entries.filter((e) => e.program).map((e) => e.path);
  ticked = fresh ? new Set(s.entries.filter((e) => e.ticked).map((e) => e.path)) : new Set(programs.filter((p) => ticked.has(p)));
  els.tickAll.parentElement!.hidden = programs.length === 0;
  els.folderList.replaceChildren(
    ...s.entries.map((entry) => {
      const row = el('li', 'entry');
      const label = el('label');
      const box = el('input');
      box.type = 'checkbox';
      box.dataset.path = entry.path;
      box.checked = ticked.has(entry.path);
      box.disabled = !entry.program;
      if (!entry.program) label.title = 'Transcribe can’t check this kind of file, so it is copied.';
      const slash = entry.path.lastIndexOf('/');
      const path = el('span', 'entry-path');
      if (slash >= 0) path.append(el('span', 'entry-dir', entry.path.slice(0, slash + 1)));
      path.append(entry.path.slice(slash + 1));
      label.append(box, path, el('span', 'entry-tag'));
      row.append(label);
      return row;
    }),
  );
  updateFolder(s);
}

/** The tags and the summary, for the boxes as they are ticked. */
function updateFolder(s: FolderState): void {
  const rows = els.folderList.children;
  let toType = 0;
  let toCopy = 0;
  s.entries.forEach((entry, i) => {
    const typed = entry.program && ticked.has(entry.path);
    if (typed) toType++;
    else if (entry.typed === 'none') toCopy++;
    const row = rows[i] as HTMLElement;
    row.dataset.action = typed ? 'type' : entry.typed === 'none' ? 'copy' : 'keep';
    row.querySelector('.entry-tag')!.textContent = tag(entry, typed);
  });
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  els.folderSummary.textContent =
    toType === 0 && toCopy === 0
      ? 'Everything is already there.'
      : [toType > 0 && `${count(toType, 'file')} to type`, toCopy > 0 && `${count(toCopy, 'file')} to copy`]
          .filter(Boolean)
          .join(', ') + '.';
  els.folderStart.textContent = toType > 0 ? 'Start typing' : 'Copy';
  els.folderStart.disabled = toType === 0 && toCopy === 0;
  els.folderCancel.textContent = s.hasSample ? 'Back' : 'Cancel';
}

els.folderList.addEventListener('change', (e) => {
  const box = e.target as HTMLInputElement;
  if (state?.mode !== 'folder' || !box.dataset.path) return;
  if (box.checked) ticked.add(box.dataset.path);
  else ticked.delete(box.dataset.path);
  updateFolder(state);
});

function tickEvery(on: boolean): void {
  if (state?.mode !== 'folder') return;
  ticked = new Set(on ? state.entries.filter((e) => e.program).map((e) => e.path) : []);
  for (const box of els.folderList.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    box.checked = ticked.has(box.dataset.path!);
  }
  updateFolder(state);
}

els.tickAll.addEventListener('click', () => tickEvery(true));
els.tickNone.addEventListener('click', () => tickEvery(false));
els.folderStart.addEventListener('click', () => vscode.postMessage({ type: 'startFolder', ticked: [...ticked] }));
els.folderCancel.addEventListener('click', () => vscode.postMessage({ type: 'cancelFolder' }));

// ---- The sample ----

function buildLines(lines: SampleLine[]): void {
  els.code.replaceChildren(
    ...lines.map((line, i) => {
      const row = el('div', 'line');
      const number = el('span', 'number', String(i + 1));
      const text = el('span', 'text');
      if (line.segments.length === 0) text.append('​');
      for (const segment of line.segments) {
        text.append(segment.kind === 'plain' ? segment.text : el('span', `t-${segment.kind}`, segment.text));
      }
      row.append(number, text);
      return row;
    }),
  );
}

function renderSample(s: Extract<PanelState, { mode: 'sample' }>): void {
  els.crumb.textContent = s.folder;
  els.crumb.hidden = s.folder === '';
  els.title.textContent = s.title;
  els.title.title = `Typed into ${s.typingPath}`;
  renderQueue(s);

  if (s.body.kind === 'failed') {
    els.status.dataset.state = 'error';
    els.message.textContent = s.body.message;
    els.meterFill.style.width = '0%';
    els.run.hidden = true;
    els.code.replaceChildren();
    return;
  }
  const body = s.body;
  buildLines(body.lines);
  applyProgress({ ...body, lineStates: body.lines.map((l) => l.state) });
}

/** Shows how the typing is going, on the lines already built. */
function applyProgress(p: SampleProgress): void {
  els.status.dataset.state = p.state;
  els.message.textContent = p.message;
  els.meterFill.style.width = `${Math.round(p.progress * 1000) / 10}%`;
  els.run.hidden = p.state !== 'done';
  els.nextFile.hidden = p.state !== 'done' || !(state?.mode === 'sample' && state.queue?.next);

  const rows = els.code.children;
  p.lineStates.forEach((line, i) => {
    const shown = line === 'current' && p.state === 'error' ? 'error' : line;
    if (rows[i]?.getAttribute('data-state') !== shown) rows[i]?.setAttribute('data-state', shown);
  });
  if (p.currentLine !== null) keepInView(rows[p.currentLine] as HTMLElement | undefined);
}

/** Scrolls the sample so the line to type now sits a third of the way down,
 *  when it has left the comfortable middle of the view. */
function keepInView(row: HTMLElement | undefined): void {
  if (!row) return;
  const view = els.code;
  const top = row.offsetTop - view.offsetTop;
  const margin = view.clientHeight * 0.2;
  if (top < view.scrollTop + margin || top + row.offsetHeight > view.scrollTop + view.clientHeight - margin) {
    view.scrollTop = top - view.clientHeight / 3;
  }
}

/** The bar that says where the sample is in the queue, and steps through it. */
function renderQueue(s: Extract<PanelState, { mode: 'sample' }>): void {
  const { queue } = s;
  els.queue.hidden = queue === null;
  if (!queue) return;
  const name = (path: string | null) => path?.split('/').pop() ?? '';
  const folder = queue.folder.split('/').pop() || queue.folder;
  els.queueWhere.replaceChildren(el('span', 'queue-count', `${queue.position} of ${queue.total}`), el('span', 'queue-folder', folder));
  els.queuePrevious.disabled = queue.previous === null;
  els.queueNext.disabled = queue.next === null;
  els.queuePrevious.title = queue.previous ? `Previous: ${name(queue.previous)}` : 'This is the first file';
  els.queueNext.title = queue.next ? `Next: ${name(queue.next)}` : 'This is the last file';
  els.nextFile.textContent = queue.next ? `Next: ${name(queue.next)} →` : 'Next file →';
}

els.run.addEventListener('click', () => vscode.postMessage({ type: 'run' }));
els.nextFile.addEventListener('click', () => vscode.postMessage({ type: 'queueStep', step: 1 }));
els.queuePrevious.addEventListener('click', () => vscode.postMessage({ type: 'queueStep', step: -1 }));
els.queueNext.addEventListener('click', () => vscode.postMessage({ type: 'queueStep', step: 1 }));
els.queueWhere.addEventListener('click', () => vscode.postMessage({ type: 'queuePick' }));
els.queueEnd.addEventListener('click', () => vscode.postMessage({ type: 'endQueue' }));

// ---- Updates ----

window.addEventListener('message', (event: MessageEvent<PanelUpdate>) => {
  const update = event.data;
  if (update?.type === 'progress') {
    applyProgress(update.progress);
    return;
  }
  if (update?.type !== 'state') return;
  const previous = state;
  state = update.state;
  els.picker.hidden = state.mode !== 'picker';
  els.folder.hidden = state.mode !== 'folder';
  els.sample.hidden = state.mode !== 'sample';
  if (state.mode === 'picker') {
    renderPicker(state);
    if (previous?.mode !== 'picker') els.search.focus();
  } else if (state.mode === 'folder') {
    const same = previous?.mode === 'folder' && previous.folder === state.folder;
    // The same list again (the extension sends it on any change): keep the
    // page as it is, so a box being ticked keeps its focus.
    if (!same || JSON.stringify(previous.entries) !== JSON.stringify(state.entries)) renderFolder(state, !same);
    else updateFolder(state);
    if (!same) els.folderStart.focus();
  } else {
    renderSample(state);
  }
});

vscode.postMessage({ type: 'ready' });
