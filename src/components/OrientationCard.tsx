import { useMemo } from 'react';
import { regenerate } from '../core/generate';
import { storeModel } from '../core/templates';
import type { Product, StoreLayout } from '../core/types';
import { StoreMap } from './StoreMap';

/**
 * "Which picture is your store?": the same map two ways round, seen from the
 * door. Tapping one sets which side Aisle 1 and Produce are on; it replaces
 * asking "is Aisle 1 on the right or the left?" in words.
 */
export function OrientationCard({ layout, products, onPick, onSkip }: {
  layout: StoreLayout;
  products: Product[];
  /** 'near': Aisle 1 and Produce on the right as you walk in; 'far': on the left. */
  onPick: (side: 'near' | 'far') => void;
  onSkip: () => void;
}) {
  const options = useMemo(() => (['near', 'far'] as const).map((side) => {
    const l = { ...layout, gen: { ...layout.gen!, aisleOne: side, produce: side, setup: undefined } };
    return { side, map: regenerate(l, storeModel(l, products)) };
  }), [layout, products]);
  return (
    <section className="card setup-card orientation-card" aria-label="Which way round is your store?">
      <p>Standing at the door, which picture looks like your store?</p>
      <div className="orientation-choices">
        {options.map((o) => (
          <button key={o.side} type="button" className="orientation-choice" onClick={() => onPick(o.side)}
            aria-label={o.side === 'near' ? 'Aisle 1 and Produce on the right' : 'Aisle 1 and Produce on the left'}>
            <StoreMap layout={o.map} you={o.map.entrance} />
            <span>{o.side === 'near' ? 'Aisle 1 and Produce on the right' : 'Aisle 1 and Produce on the left'}</span>
          </button>
        ))}
      </div>
      <button type="button" className="link" onClick={onSkip}>Not sure</button>
    </section>
  );
}
