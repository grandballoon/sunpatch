/* PROTOTYPE. Pinned sketches: links kept to copy later, newest pin first.
 * Pure: the panel keeps the list in chrome.storage and passes it in. */

import { isSketch, linkUrl, readSite, sameSketch, type Site, type SketchLink } from './sketchbook';

/** A sketch kept to copy later. Only where it is and what it is called: its
 *  files are fetched when it is copied, so they are never out of date. */
export interface Pin {
  site: Site;
  user: string;
  id: string;
  /** The readable name a link may use in place of its id. */
  slug: string | null;
  name: string;
  pinnedAt: string;
}

export function pinOf(sketch: { site: Site; user: string; id: string; slug: string | null; name: string }, now: string): Pin {
  return { site: sketch.site, user: sketch.user, id: sketch.id, slug: sketch.slug, name: sketch.name, pinnedAt: now };
}

export function pinUrl(pin: Pin): string {
  return linkUrl(pin);
}

/** The pin of the sketch a link points to, by its id or its slug. */
export function findPin(pins: readonly Pin[], link: SketchLink): Pin | null {
  return pins.find((p) => isSketch(link, p)) ?? null;
}

/** `pins` with `pin` first, and no other pin of the same sketch. */
export function addPin(pins: readonly Pin[], pin: Pin): Pin[] {
  return [pin, ...pins.filter((p) => !sameSketch(p, pin))];
}

export function removePin(pins: readonly Pin[], pin: Pin): Pin[] {
  return pins.filter((p) => !sameSketch(p, pin));
}

/** The pins in what storage holds, leaving out anything that is not one, as
 *  storage written by an older build; a pin an older build kept names no
 *  site, and is of the editor. */
export function readPins(stored: unknown): Pin[] {
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((p) => p && typeof p.user === 'string' && typeof p.id === 'string' && typeof p.name === 'string')
    .map((p) => ({ site: readSite(p.site), user: p.user, id: p.id, slug: typeof p.slug === 'string' ? p.slug : null, name: p.name, pinnedAt: String(p.pinnedAt ?? '') }));
}

