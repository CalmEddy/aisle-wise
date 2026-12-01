import { describe, expect, it } from 'vitest';
import { CONFLICT_MS, conflictMessage, conflictTap, cueMessage, cueTap, KEEP_RADIUS, KEPT_MS, pickedUpSince } from './cue';

const cue = { placeId: 'produce', mark: { x: 10, y: 8 } };

describe('what a tap means while the cue is showing', () => {
  it('on the marker keeps it', () => {
    expect(cueTap(cue, { x: 10.5, y: 8.5 })).toBe('keep');
    expect(cueTap(cue, { x: 10 + KEEP_RADIUS, y: 8 })).toBe('keep');
  });
  it('on the same shelf keeps it, even away from the marker', () => {
    expect(cueTap(cue, { x: 14, y: 12, placeId: 'produce' })).toBe('keep');
  });
  it('on another shelf or area moves the item there', () => {
    expect(cueTap(cue, { x: 20, y: 8, placeId: 'dairy' })).toBe('move');
  });
  it('on open floor does nothing for the cue', () => {
    expect(cueTap(cue, { x: 20, y: 20 })).toBe('none');
  });
  it('the marker wins over a shelf next to it', () => {
    expect(cueTap(cue, { x: 11, y: 8, placeId: 'dairy' })).toBe('keep');
  });
});

describe('the message', () => {
  it('says what happened and what a tap does', () => {
    expect(cueMessage({ status: 'new', name: 'Bananas', label: 'Produce' })).toBe('Bananas placed at Produce. Tap the dot to keep it, or another shelf to move it.');
  });
  it('after a move says where it went', () => {
    expect(cueMessage({ status: 'moved', name: 'Bananas', label: 'Aisle 3' })).toMatch(/^Moved Bananas to Aisle 3\./);
  });
  it('after keeping it just confirms', () => {
    expect(cueMessage({ status: 'kept', name: 'Bananas', label: 'Produce' })).toBe('Kept Bananas at Produce.');
  });
});

describe('how long it stays', () => {
  it('a kept marker fades after a moment', () => {
    expect(KEPT_MS).toBeLessThanOrEqual(2000);
  });
  it('an unkept one stays until another item is picked up', () => {
    const before = new Set(['milk']);
    expect(pickedUpSince(before, ['milk'])).toBe(false);
    expect(pickedUpSince(before, [])).toBe(false);
    expect(pickedUpSince(before, ['milk', 'bread'])).toBe(true);
  });
});

describe('the "saved there, are you here?" question', () => {
  const saved = { placeId: 'aisle3', mark: { x: 6, y: 8 } };
  const here = { placeId: 'aisle5', mark: { x: 14, y: 8 } };
  it('tapping the saved marker keeps it, tapping the one where you are moves it', () => {
    expect(conflictTap(saved, here, { x: 6.5, y: 8 })).toBe('keep');
    expect(conflictTap(saved, here, { x: 14, y: 8.5 })).toBe('move');
  });
  it('tapping either shelf does the same', () => {
    expect(conflictTap(saved, here, { x: 6, y: 12, placeId: 'aisle3' })).toBe('keep');
    expect(conflictTap(saved, here, { x: 14, y: 12, placeId: 'aisle5' })).toBe('move');
  });
  it('the nearer marker wins when both are close', () => {
    const close = { placeId: 'b', mark: { x: 8, y: 8 } };
    expect(conflictTap(saved, close, { x: 7.8, y: 8 })).toBe('move');
    expect(conflictTap(saved, close, { x: 6.2, y: 8 })).toBe('keep');
  });
  it('anywhere else does nothing', () => {
    expect(conflictTap(saved, here, { x: 25, y: 20 })).toBe('none');
    expect(conflictTap(saved, here, { x: 25, y: 20, placeId: 'dairy' })).toBe('none');
  });
  it('the message names both places and says what to do', () => {
    expect(conflictMessage({ name: 'Oatmeal', savedLabel: 'Aisle 3', hereLabel: 'Aisle 5' }))
      .toBe('Oatmeal is in your cart, but it’s saved at Aisle 3. Is it here at Aisle 5?');
  });
  it('fades after a while, and then keeps the saved place', () => {
    expect(CONFLICT_MS).toBeGreaterThanOrEqual(5000);
  });
});
