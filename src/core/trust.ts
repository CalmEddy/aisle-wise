import type { Location } from './locate';
import type { StoreLayout } from './types';

/**
 * How much to trust where an item is shown. Derived from what's saved, so it
 * needs no new stored data (and nothing new to sync).
 *
 * - told: the shopper said or saved it (a saved spot, or an answer like "aisle 7").
 * - inferred: worked out from a neighbour of the same kind, or from where the
 *   kind usually lives in this store. Nobody said it.
 * - unknown: nothing to go on yet (or only the kind's usual department).
 * - not-sold: marked as not sold here.
 */
export type LocationStatus = 'told' | 'inferred' | 'unknown' | 'not-sold';

export interface Trust {
  status: LocationStatus;
  /**
   * Where it's drawn is a guess: inferred, or on a shelf the map only assumes
   * (a generated part nobody has confirmed). A told item can still be approximate.
   */
  approx: boolean;
  /** For inferred items: the spot one tap on Confirm would save. */
  confirmKey?: string;
}

export function locationTrust(loc: Location, layout: StoreLayout): Trust {
  switch (loc.kind) {
    case 'not-sold':
      return { status: 'not-sold', approx: false };
    case 'clue':
      return { status: 'told', approx: false };
    case 'guess':
    case 'unknown':
      return { status: 'unknown', approx: false };
    case 'spot': {
      const assumedPlace = !!layout.places.find((p) => p.id === loc.spot.placeId)?.guess;
      return loc.exact
        ? { status: 'told', approx: assumedPlace }
        : { status: 'inferred', approx: true, confirmKey: loc.spot.key };
    }
  }
}
