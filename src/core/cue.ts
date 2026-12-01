/**
 * The placement cue: when an item gets a place, the map shows where (a pulsing
 * marker and an outlined shelf) instead of a box with Change and Undo.
 *
 * - Tap the marker, or its shelf: keep it (the marker settles, then fades).
 * - Tap another shelf or area: move the item there.
 * - Tap open floor: nothing for the cue (it's just "where I am").
 * - It stays until the next item is picked up (or the shopper keeps or undoes it), so there is time to
 *   see it. Nothing is saved by keeping it: the place was saved when the marker appeared.
 */

/** How long it stays after being kept (ms), so the tap visibly lands, then it fades. */
export const KEPT_MS = 1400;
/** A tap this close to the marker (map squares) counts as a tap on it. */
export const KEEP_RADIUS = 3;

/** 'old' is the place an item was already saved at, shown next to where you are when they differ. */
export type CueStatus = 'new' | 'moved' | 'kept' | 'old';

/** What a tap on the map means while a cue is showing. */
export type CueTap = 'keep' | 'move' | 'none';

export function cueTap(
  cue: { placeId?: string; mark: { x: number; y: number } },
  tap: { x: number; y: number; placeId?: string },
): CueTap {
  if (Math.hypot(tap.x - cue.mark.x, tap.y - cue.mark.y) <= KEEP_RADIUS) return 'keep';
  if (tap.placeId && tap.placeId === cue.placeId) return 'keep';
  if (tap.placeId) return 'move';
  return 'none';
}

/** The small message that goes with the cue. */
export function cueMessage(c: { status: CueStatus; name: string; label: string }): string {
  switch (c.status) {
    case 'kept': return `Kept ${c.name} at ${c.label}.`;
    case 'moved': return `Moved ${c.name} to ${c.label}. Tap the dot to keep it, or another shelf to move it again.`;
    default: return `${c.name} placed at ${c.label}. Tap the dot to keep it, or another shelf to move it.`;
  }
}

/** Whether picking up something else ends the cue: a done item that wasn't done when the cue appeared. */
export function pickedUpSince(doneAtCue: ReadonlySet<string>, doneNow: readonly string[]): boolean {
  return doneNow.some((id) => !doneAtCue.has(id));
}

/** How long a "saved there, are you here?" question stays before it fades (the saved place is kept). */
export const CONFLICT_MS = 10000;

/** What a tap on the map means while the "saved there, are you here?" question is showing. */
export type ConflictTap = 'keep' | 'move' | 'none';

type Spot = { placeId?: string; mark: { x: number; y: number } };

/**
 * An item was put in the cart away from where it's saved. Tapping the saved spot keeps it; tapping where you
 * are (or its shelf) moves it here. Whichever marker is nearer wins when both are close.
 */
export function conflictTap(saved: Spot, here: Spot, tap: { x: number; y: number; placeId?: string }): ConflictTap {
  const dSaved = Math.hypot(tap.x - saved.mark.x, tap.y - saved.mark.y);
  const dHere = Math.hypot(tap.x - here.mark.x, tap.y - here.mark.y);
  if (Math.min(dSaved, dHere) <= KEEP_RADIUS) return dHere < dSaved ? 'move' : 'keep';
  if (tap.placeId && tap.placeId === here.placeId && tap.placeId !== saved.placeId) return 'move';
  if (tap.placeId && tap.placeId === saved.placeId) return 'keep';
  return 'none';
}

/** The message that goes with the question. */
export function conflictMessage(c: { name: string; savedLabel: string; hereLabel: string }): string {
  return `${c.name} is in your cart, but it’s saved at ${c.savedLabel}. Is it here at ${c.hereLabel}?`;
}
