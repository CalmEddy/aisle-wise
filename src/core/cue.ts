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

export type CueStatus = 'new' | 'moved' | 'kept';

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
