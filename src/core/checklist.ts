import { unlabeledWalkways } from './aisles';
import { isUncategorizedPlace } from './taxonomy';
import type { Rect, StoreLayout } from './types';

/**
 * The map editor's setup checklist: the four things a new store needs, each done or not, with what to show on the map
 * for the ones that aren't.
 */

export type StepId = 'door' | 'aisles' | 'numbers' | 'stocked';

export interface Step {
  id: StepId;
  label: string;
  done: boolean;
  /** Waiting on an earlier step (nothing to number until aisles are drawn). */
  blocked?: boolean;
  /** One line on where it stands, or what to do. */
  text: string;
  /** What "Show me" points at on the map. */
  show?: { places?: string[]; walkways?: Rect[] };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function setupSteps(layout: StoreLayout): Step[] {
  const shelves = layout.places.filter((p) => p.kind === 'shelf');
  const drawn = shelves.length >= 2;
  const walkways = drawn ? unlabeledWalkways(layout) : [];
  const bare = layout.places.filter(isUncategorizedPlace);
  // The door is still to be set while the first-time step is waiting (hand-drawn stores have none).
  const doorDone = layout.gen?.setup !== 'entrance';
  return [
    {
      id: 'door', label: 'Door', done: doorDone,
      text: doorDone ? 'Shoppers come in at IN.' : 'Tap Door, then tap where shoppers come in.',
    },
    {
      id: 'aisles', label: 'Aisles drawn', done: drawn,
      text: drawn ? `${plural(shelves.length, 'shelf', 'shelves')} on the map.` : 'Paint your aisles with Aisle brush.',
    },
    {
      id: 'numbers', label: 'Aisles numbered', done: drawn && walkways.length === 0, blocked: !drawn,
      text: !drawn ? 'Draw aisles first.' : walkways.length === 0 ? 'Every aisle has a number.' : `${plural(walkways.length, 'aisle')} without a number.`,
      ...(walkways.length > 0 && { show: { walkways } }),
    },
    {
      id: 'stocked', label: 'Shelves stocked', done: drawn && bare.length === 0, blocked: !drawn,
      text: !drawn ? 'Draw aisles first.' : bare.length === 0 ? 'Every shelf says what is on it.' : `${plural(bare.length, 'shelf', 'shelves')} or area still empty. Open Sections on the first one.`,
      ...(bare.length > 0 && { show: { places: bare.map((p) => p.id) } }),
    },
  ];
}
