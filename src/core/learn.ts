import type { Catalog } from './catalog';
import { DEPTS } from './clues';
import { BACK_WALL, type StoreModel } from './generate';
import { applyTrips } from './orderMap';
import { answerModel } from './templates';
import type { Trip } from './trips';
import type { Arrangement, GeneratedMap, LayoutSetting, Product, StoreLayout } from './types';

/**
 * The autobuild. Check-off order places sections the shopper has not already
 * put on the map (see orderMap.ts). It does not ask which way the store faces:
 * the questions below are only for when a setting is still offered by hand.
 */

export interface LayoutQuestion {
  setting: LayoutSetting;
  text: string;
  options: { label: string; patch: Partial<GeneratedMap> }[];
}

export interface Learned {
  /** Arrangement switches the trips used to flip. The autobuild no longer sets these; the order places sections instead. */
  apply: Arrangement;
  /** One question, for what the trips can't settle. The autobuild does not ask. */
  question?: LayoutQuestion;
  /** Picks used. */
  picks: number;
  /** Derived spots for items with no category. Not a shopper-saved location. */
  itemAt?: Record<string, string>;
  /** Set when the map does not yet show what the trips imply. */
  notice?: string;
  /** Changes when the learned sections change. */
  stamp?: string;
}

const deptName = (id: string) => DEPTS.find((d) => d.id === id)?.name ?? id;

/** Settings that make a difference for this store (enough aisles, the departments involved). */
export function relevant(model: StoreModel): (keyof Arrangement)[] {
  const out: (keyof Arrangement)[] = [];
  if (model.aisles.length >= 2) out.push('aisleOne');
  if (unplaced(model, 'produce') || unplaced(model, 'frozen')) out.push('produce');
  if (unplacedBack(model).length >= 2) out.push('backWall');
  return out;
}

/** A department in the store whose wall no answer has said (so it goes where stores usually put it). */
const unplaced = (model: StoreModel, d: string) => model.sections.some((s) => s.dept === d && !s.wall);
/** Back-wall departments placed by the usual order (no wall said). */
export const unplacedBack = (model: StoreModel) => BACK_WALL.filter((d) => unplaced(model, d));

/** The question for a setting, in the shopper's terms. */
export function questionFor(setting: LayoutSetting, model: StoreModel): LayoutQuestion | undefined {
  switch (setting) {
    case 'entrance':
      // The entrance is taken to be in the middle of the front; it's dragged on the map if not.
      return undefined;
    case 'aisleOne':
      return {
        setting,
        text: 'Walking in, is Aisle 1 on the right side of the store or the left?',
        options: [
          { label: 'On the right', patch: { aisleOne: 'near' } },
          { label: 'On the left', patch: { aisleOne: 'far' } },
        ],
      };
    case 'produce': {
      const produce = unplaced(model, 'produce');
      return {
        setting,
        text: produce ? 'Walking in, is Produce along the right wall or the left wall?' : 'Walking in, is the frozen food along the left wall or the right wall?',
        options: [
          { label: produce ? 'Right wall' : 'Left wall', patch: { produce: 'near' } },
          { label: produce ? 'Left wall' : 'Right wall', patch: { produce: 'far' } },
        ],
      };
    }
    case 'backWall': {
      const back = unplacedBack(model);
      if (back.length < 2) return undefined;
      const first = deptName(back[0]);
      const last = deptName(back[back.length - 1]);
      return {
        setting,
        text: `Along the back wall, which is on the left: ${first} or ${last}?`,
        options: [
          { label: first, patch: { backWall: 'usual' } },
          { label: last, patch: { backWall: 'reversed' } },
        ],
      };
    }
  }
}

/**
 * What the trips at this store add to the map. Sections the shopper already
 * placed (a clue, a seed, a locked shelf) stay. The autobuild does not ask.
 */
export function learnArrangement(layout: StoreLayout, products: Product[], trips: Trip[], catalog: Catalog): Learned {
  if (!layout.gen?.enabled) return { apply: {}, picks: 0 };
  const learned = applyTrips(answerModel(layout, products), layout, products, trips, catalog);
  return {
    apply: {},
    picks: learned.picks,
    itemAt: learned.itemAt,
    ...(learned.notice && { notice: learned.notice }),
    ...(learned.stamp && { stamp: learned.stamp }),
  };
}

/** What changed, in a sentence ("aisle 1 is on the left"). */
export function describeArrangement(a: Arrangement, model?: StoreModel): string {
  const parts: string[] = [];
  if (a.aisleOne) parts.push(a.aisleOne === 'far' ? 'aisle 1 is on the left' : 'aisle 1 is on the right');
  if (a.produce) {
    const produce = !model || model.depts.includes('produce');
    parts.push(produce
      ? (a.produce === 'far' ? 'Produce is along the left wall' : 'Produce is along the right wall')
      : (a.produce === 'far' ? 'frozen food is along the right wall' : 'frozen food is along the left wall'));
  }
  if (a.backWall) parts.push(a.backWall === 'reversed' ? 'the back wall runs the other way' : 'the back wall runs the usual way');
  return parts.join('; ');
}
