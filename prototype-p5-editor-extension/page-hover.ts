/* PROTOTYPE. The pop-up documentation's shell, in the editor page's world:
 * it watches the mouse over the editor, asks hoverAt what to show, and
 * shows it. What to show, and whether to, is hoverAt's to decide.
 *
 * The pop-up is a child of <body>, not of the editor, so nothing in the
 * editor's layout can clip or cover it: an ancestor's stacking context, or
 * one that makes `position: fixed` relative to itself. It takes its colors
 * from the editor, so it still matches the theme, light or dark.
 *
 * Leaving the name does not close it at once, but after a moment, so the
 * mouse can cross to the pop-up, which stays open while the mouse is on it
 * and its link can be clicked. */

import reference from './docs.generated.json';
import { hoverAt, textRuns, type Hover, type Reference } from './hover-docs';

type View = any;

const SHOW_DELAY_MS = 300;
const HIDE_DELAY_MS = 300;
const MAX_SIGNATURES = 3;

const style = document.createElement('style');
style.textContent = `
.tp-docs { position: fixed; z-index: 2147483647; box-sizing: border-box; max-width: min(440px, calc(100vw - 16px)); max-height: min(320px, calc(100vh - 16px)); overflow: auto;
  margin: 0; padding: 8px 10px; font: 13px/1.45 system-ui, sans-serif; text-align: left; border-radius: 4px;
  border: 1px solid color-mix(in srgb, currentColor 25%, transparent); box-shadow: 0 2px 10px rgba(0,0,0,.25); }
.tp-docs code, .tp-docs .tp-sig, .tp-docs dt { font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 12px; }
.tp-docs .tp-sig { display: block; margin: 0 0 2px; overflow-wrap: anywhere; font-weight: 600; }
.tp-docs .tp-more { display: block; opacity: .7; font-size: 12px; }
.tp-docs p { margin: 6px 0 0; }
.tp-docs .tp-sigs { margin-top: 8px; }
.tp-docs > :first-child { margin-top: 0; }
.tp-docs dl { margin: 6px 0 0; display: grid; grid-template-columns: max-content 1fr; gap: 2px 8px; font-size: 12px; }
.tp-docs dd { margin: 0; }
.tp-docs a { display: inline-block; margin-top: 6px; color: inherit; font-size: 12px; }
`;
document.head.append(style);

export interface HoverStats {
  shown: number;
  /** Whether the last pop-up's first line could be seen, or what covered it. */
  check: string;
}

export const hoverStats: HoverStats = { shown: 0, check: '—' };

let popup: HTMLElement | null = null;
let shownFor: { hover: Hover; rect: DOMRect } | null = null;
let showTimer = 0;
let hideTimer = 0;
let onChecked: () => void = () => {};

function removePopup() {
  clearTimeout(hideTimer);
  popup?.remove();
  popup = null;
  shownFor = null;
}

/** Closes the pop-up, and forgets one about to be shown. */
export function hideHover() {
  clearTimeout(showTimer);
  removePopup();
}

/** Closes the pop-up in a moment, leaving a pop-up about to be shown, as
 *  for the next name the mouse rests on, to be shown. */
function hideSoon() {
  clearTimeout(hideTimer);
  if (popup) hideTimer = window.setTimeout(removePopup, HIDE_DELAY_MS);
}

function keep() {
  clearTimeout(hideTimer);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function runs(text: string): Node[] {
  return textRuns(text).map((r) => (r.code ? el('code', {}, r.text) : document.createTextNode(r.text)));
}

function content(hover: Hover): Node[] {
  const { doc } = hover;
  const nodes: Node[] = [];
  for (const para of doc.description.split(/\n\s*\n/).filter(Boolean)) nodes.push(el('p', {}, ...runs(para.replace(/\s*\n\s*/g, ' '))));
  const sigs = doc.signatures.length > 0 ? doc.signatures : [hover.name];
  nodes.push(
    el(
      'div',
      { className: 'tp-sigs' },
      ...sigs.slice(0, MAX_SIGNATURES).map((s) => el('code', { className: 'tp-sig' }, s)),
      ...(sigs.length > MAX_SIGNATURES ? [el('span', { className: 'tp-more' }, `and ${sigs.length - MAX_SIGNATURES} more ways to call it`)] : []),
    ),
  );
  if (doc.params.length > 0 || doc.returns) {
    nodes.push(
      el(
        'dl',
        {},
        ...doc.params.flatMap((p) => [el('dt', {}, p.name), el('dd', {}, ...runs(p.text))]),
        ...(doc.returns ? [el('dt', {}, 'returns'), el('dd', {}, ...runs(doc.returns))] : []),
      ),
    );
  }
  nodes.push(el('a', { href: hover.url, target: '_blank', rel: 'noreferrer' }, `${hover.name} in the p5.js reference ↗`));
  return nodes;
}

/** The editor's colors: the nearest background that is not transparent. */
function colors(view: View): { color: string; background: string } {
  const color = getComputedStyle(view.contentDOM).color;
  for (let e: Element | null = view.contentDOM; e; e = e.parentElement) {
    const bg = getComputedStyle(e).backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return { color, background: bg };
  }
  return { color, background: 'white' };
}

/** The box the name takes on screen, or null when it is off screen. */
function nameRect(view: View, hover: Hover): DOMRect | null {
  const a = view.coordsAtPos(hover.from, 1);
  const b = view.coordsAtPos(hover.to, -1);
  if (!a || !b || b.bottom > a.bottom + 2) return null;
  return new DOMRect(a.left, a.top, b.right - a.left, a.bottom - a.top);
}

const inside = (r: DOMRect, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

function describe(e: Element | null): string {
  if (!e) return 'nothing';
  const cls = typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : '';
  return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${cls}`;
}

/** Whether the pop-up's first line can be seen where it was put. */
function check(p: HTMLElement, top: number, left: number): string {
  const r = p.getBoundingClientRect();
  const first = p.firstElementChild?.getBoundingClientRect();
  if (!first) return 'empty';
  const at = document.elementFromPoint(first.left + 4, first.top + first.height / 2);
  const placed = Math.abs(r.top - top) > 1 || Math.abs(r.left - left) > 1 ? ` but placed at ${Math.round(r.left)},${Math.round(r.top)}, not ${Math.round(left)},${Math.round(top)}` : '';
  return (p.contains(at) ? 'first line visible' : `first line covered by ${describe(at)}`) + placed;
}

function show(view: View, hover: Hover, rect: DOMRect) {
  hideHover();
  const { color, background } = colors(view);
  const p = el('div', { className: 'tp-docs' }, ...content(hover));
  p.style.color = color;
  p.style.background = background;
  p.addEventListener('mouseenter', () => {
    keep();
    clearTimeout(showTimer);
  });
  p.addEventListener('mouseleave', hideSoon);
  document.body.append(p);
  const height = p.offsetHeight;
  const width = p.offsetWidth;
  const below = rect.bottom + 4;
  const top = below + height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - 4 - height);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  p.style.top = `${top}px`;
  p.style.left = `${left}px`;
  popup = p;
  shownFor = { hover, rect };
  hoverStats.shown++;
  try {
    hoverStats.check = check(p, top, left);
  } catch (e) {
    hoverStats.check = `check failed: ${String(e)}`;
  }
  onChecked();
}

function onMove(view: View, e: MouseEvent) {
  clearTimeout(showTimer);
  if (shownFor && inside(shownFor.rect, e.clientX, e.clientY)) {
    keep();
    return;
  }
  hideSoon();
  showTimer = window.setTimeout(() => {
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos === null) return;
    const hover = hoverAt(reference as Reference, view.state.doc.toString(), pos);
    const rect = hover && nameRect(view, hover);
    // posAtCoords gives the nearest place, even past the end of a line.
    if (hover && rect && inside(rect, e.clientX, e.clientY)) show(view, hover, rect);
  }, SHOW_DELAY_MS);
}

/** Starts the pop-ups on `view`, calling `checked` after each is shown;
 *  returns what stops them. */
export function attachHover(view: View, checked: () => void): () => void {
  onChecked = checked;
  const move = (e: MouseEvent) => onMove(view, e);
  const leave = () => {
    clearTimeout(showTimer);
    hideSoon();
  };
  view.contentDOM.addEventListener('mousemove', move);
  view.contentDOM.addEventListener('mouseleave', leave);
  view.scrollDOM.addEventListener('scroll', hideHover, { passive: true });
  view.dom.addEventListener('keydown', hideHover);
  return () => {
    hideHover();
    view.contentDOM.removeEventListener('mousemove', move);
    view.contentDOM.removeEventListener('mouseleave', leave);
    view.scrollDOM.removeEventListener('scroll', hideHover);
    view.dom.removeEventListener('keydown', hideHover);
  };
}
