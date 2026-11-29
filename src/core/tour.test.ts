import { describe, expect, it } from 'vitest';
import { advance, checklist, endTour, initialTour, isFirstVisit, showSharing, startTour, type ChecklistContext } from './tour';

const has = (keys: string[]) => (k: string) => keys.includes(k);

describe('who gets the tour', () => {
  it('a first visit has nothing saved', () => {
    expect(isFirstVisit(has([]))).toBe(true);
    expect(isFirstVisit(has(['aw.items']))).toBe(false);
    expect(isFirstVisit(has(['aw.welcomed']))).toBe(false);
  });
  it('people who were here before get no tour and no checklist', () => {
    expect(initialTour(false)).toEqual({ checklistDismissed: true });
    expect(initialTour(true)).toEqual({});
  });
});

describe('the steps', () => {
  it('start with adding things, and move on at three', () => {
    const s = startTour({});
    expect(s).toMatchObject({ step: 'add', started: true, checklistDismissed: false });
    expect(advance('add', { toBuy: 2, inCart: 0 })).toBe('add');
    expect(advance('add', { toBuy: 3, inCart: 0 })).toBe('sorted');
    expect(advance('add', { toBuy: 1, inCart: 2 })).toBe('sorted');
  });
  it('ticking one off ends the last step; the in-between steps wait for a tap', () => {
    expect(advance('sorted', { toBuy: 3, inCart: 0 })).toBe('sorted');
    expect(advance('gotit', { toBuy: 2, inCart: 0 })).toBe('gotit');
    expect(advance('gotit', { toBuy: 2, inCart: 1 })).toBe('done');
    expect(advance(undefined, { toBuy: 9, inCart: 9 })).toBeUndefined();
  });
  it('ending the tour keeps the checklist', () => {
    expect(endTour(startTour({}))).toMatchObject({ step: undefined, started: true, checklistDismissed: false });
  });
});

describe('the checklist', () => {
  const base: ChecklistContext = { ownStore: false, itemsAdded: 0, trips: 0, placesKnown: 0, inHousehold: false, householdAvailable: true };
  it('lists what is left, and ticks what is done', () => {
    const l = checklist({ ...base, ownStore: true, itemsAdded: 4 });
    expect(l.map((i) => [i.id, i.done])).toEqual([['store', true], ['items', true], ['trip', false], ['confirm', false], ['household', false]]);
  });
  it('leaves out the household step where sharing is not available', () => {
    expect(checklist({ ...base, householdAvailable: false }).map((i) => i.id)).not.toContain('household');
  });
  it('confirming needs a few places known', () => {
    expect(checklist({ ...base, placesKnown: 2 }).find((i) => i.id === 'confirm')!.done).toBe(false);
    expect(checklist({ ...base, placesKnown: 3 }).find((i) => i.id === 'confirm')!.done).toBe(true);
  });
});

describe('sharing tools', () => {
  it('stay out of the way for a new user until a first trip', () => {
    expect(showSharing(startTour({}), 0)).toBe(false);
    expect(showSharing(startTour({}), 1)).toBe(true);
    expect(showSharing({ started: true, step: 'done' }, 0)).toBe(true);
  });
  it('are always there for people who were here before, or who dismissed the checklist', () => {
    expect(showSharing(initialTour(false), 0)).toBe(true);
    expect(showSharing({ started: true, checklistDismissed: true }, 0)).toBe(true);
  });
});
