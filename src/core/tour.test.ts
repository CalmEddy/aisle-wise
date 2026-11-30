import { describe, expect, it } from 'vitest';
import { advance, checklist, endTour, initialTour, isFirstVisit, LISTS_STEPS, nextStep, progress, showSharing, startTour, TRACKS, type ChecklistContext } from './tour';

const has = (keys: string[]) => (k: string) => keys.includes(k);

describe('who gets the tour', () => {
  it('a first visit has nothing saved', () => {
    expect(isFirstVisit(has([]))).toBe(true);
    expect(isFirstVisit(has(['aw.items']))).toBe(false);
    expect(isFirstVisit(has(['aw.welcomed']))).toBe(false);
  });
  it('people who were here before get no tour and no checklist', () => {
    expect(initialTour(false)).toEqual({ checklistDismissed: true });
    expect(initialTour(true)).toEqual({ fresh: true });
  });
});

describe('the steps', () => {
  it('start with adding things, and move on at three', () => {
    const s = startTour({}, 'make');
    expect(s).toMatchObject({ step: 'add', track: 'make', started: true, checklistDismissed: false });
    expect(advance('add', 'make', { toBuy: 2, inCart: 0 })).toBe('add');
    expect(advance('add', 'make', { toBuy: 3, inCart: 0 })).toBe('amounts');
    expect(advance('add', 'shop', { toBuy: 3, inCart: 0 })).toBe('sorted');
    expect(advance('add', 'make', { toBuy: 1, inCart: 2 })).toBe('amounts');
  });
  it('ticking one off ends that step; the other steps wait for Next', () => {
    expect(advance('amounts', 'make', { toBuy: 3, inCart: 0 })).toBe('amounts');
    expect(advance('sorted', 'shop', { toBuy: 3, inCart: 0 })).toBe('sorted');
    expect(advance('gotit', 'shop', { toBuy: 2, inCart: 0 })).toBe('gotit');
    expect(advance('gotit', 'shop', { toBuy: 2, inCart: 1 })).toBe('done');
    expect(advance(undefined, 'make', { toBuy: 9, inCart: 9 })).toBeUndefined();
  });
  it('every step has a next one, so Next always goes somewhere', () => {
    for (const track of ['make', 'shop'] as const) {
      const order = TRACKS[track];
      order.slice(0, -1).forEach((step, i) => expect(nextStep(step, track)).toBe(order[i + 1]));
      expect(nextStep('done', track)).toBeUndefined();
    }
  });
  it('the list-making track teaches the list tools before going shopping', () => {
    expect(TRACKS.make).toEqual(['add', 'amounts', 'tools', 'sorted', 'gotit', 'done']);
    expect(TRACKS.shop).toEqual(['add', 'sorted', 'gotit', 'done']);
    expect(LISTS_STEPS).toEqual(['amounts', 'tools']);
  });
  it('counts where you are on your track', () => {
    expect(progress('amounts', 'make')).toEqual({ at: 2, of: 6 });
    expect(progress('sorted', 'shop')).toEqual({ at: 2, of: 4 });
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
    expect(showSharing(startTour(initialTour(true)), 0)).toBe(false);
    expect(showSharing(startTour(initialTour(true)), 1)).toBe(true);
    expect(showSharing({ fresh: true, started: true, step: 'done' }, 0)).toBe(true);
  });
  it('are always there for people who were here before, even if they restart the tour', () => {
    expect(showSharing(initialTour(false), 0)).toBe(true);
    expect(showSharing(startTour(initialTour(false)), 0)).toBe(true);
  });
  it('come back when a new user folds the checklist away', () => {
    expect(showSharing({ fresh: true, started: true, checklistDismissed: true }, 0)).toBe(true);
  });
});
