import { Icon } from './Icon';

/** The steps of the first-use tour of stocking a store, in order. `focus` is the part of the screen it is about. */
export const STOCK_TOUR: { title: string; body: string; focus: 'tray' | 'map' | 'edit' }[] = [
  { title: 'Drag a kind onto a shelf', focus: 'tray', body: 'The chips are the kinds of things on your lists. Drag one onto a shelf on the map, or tap a chip and then tap a shelf (it goes on that one shelf, then the chip lets go).' },
  { title: 'Put more than one on a shelf', focus: 'map', body: 'Drop a chip on a shelf that already has one and it goes beside it: a bar shows where. Drag a section onto another to swap them.' },
  { title: 'Put one there by mistake?', focus: 'map', body: 'Drag the section off the shelf, or tap the shelf and press × on it. Undo is always in the message at the bottom.' },
  { title: 'Drop your items on shelves', focus: 'tray', body: 'Switch the chips to Your list, then drag an item onto the exact spot where it is. The shelf is stocked with its kind too.' },
  { title: 'Fine-tune with Edit map', focus: 'edit', body: 'To draw, move or resize shelves, use Edit map. Tap a shelf there and open Sections to name it, split it or say what is on each part. You can come back to this tour any time.' },
];

/**
 * A short, skippable tour of stocking a new store, one card at a time under the map so the map stays in reach.
 * It only explains: everything it mentions is on the screen already.
 */
export function StockTour({ step, onStep, onEditMap, onClose }: {
  step: number;
  onStep: (n: number) => void;
  /** Takes the person to Edit map (the last step). */
  onEditMap?: () => void;
  onClose: () => void;
}) {
  const t = STOCK_TOUR[step];
  const last = step === STOCK_TOUR.length - 1;
  return (
    <section className="card tour-card stock-tour" aria-label="Stocking tour" aria-live="polite">
      <p className="tour-step muted small">Stocking tour · {step + 1} of {STOCK_TOUR.length}</p>
      <h3>{t.title}</h3>
      <p className="small tour-body">{t.body}</p>
      <div className="tour-actions">
        <button type="button" className="link" onClick={onClose}>Skip the tour</button>
        <span className="tour-nav">
          {step > 0 && <button type="button" className="btn" onClick={() => onStep(step - 1)}>Back</button>}
          {last && onEditMap && <button type="button" className="btn" onClick={onEditMap}><Icon name="map" /> Edit map</button>}
          <button type="button" className="btn primary" onClick={() => (last ? onClose() : onStep(step + 1))}>{last ? 'Got it' : 'Next'}</button>
        </span>
      </div>
    </section>
  );
}
