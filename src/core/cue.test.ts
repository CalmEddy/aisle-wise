import { describe, expect, it } from 'vitest';
import { cueMessage, cueTap, KEEP_RADIUS, KEPT_MS, pickedUpSince } from './cue';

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
