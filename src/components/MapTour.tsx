/** The steps of the first-use tour of stocking a new store from the map on the Shop tab, in order. */
export const MAP_TOUR: { title: string; body: string }[] = [
  { title: 'This is your store’s map', body: 'The shelves are empty. Fill them in right here on the Shop tab: nothing else to open.' },
  { title: 'Say what a shelf holds', body: 'Press and hold a shelf, then choose Sections. Drag kinds of things (Dairy, Produce…) onto it, or tap one to add it. Press Done when it looks right.' },
  { title: 'Drop your items on shelves', body: 'Under the map, “Drop these items on the map” lists things on your list that have no spot yet. Drag one onto the exact place it is, and the shelf takes on its kind.' },
  { title: 'Fix a mistake', body: 'Drag an item or section off the shelf, or open the shelf’s Sections again. Undo is always in the message at the bottom.' },
  { title: 'Draw or move shelves', body: 'To draw, move or resize shelves, use Edit map from the map’s menu.' },
];

/**
 * A short, skippable tour of stocking a new store, one card at a time under the map so the map stays in reach.
 * It only explains: everything it mentions is on the screen already.
 */
export function MapTour({ step, onStep, onClose }: {
  step: number;
  onStep: (n: number) => void;
  onClose: () => void;
}) {
  const t = MAP_TOUR[step];
  const last = step === MAP_TOUR.length - 1;
  return (
    <section className="card tour-card map-tour" aria-label="Map tour" aria-live="polite">
      <p className="tour-step muted small">Map tour · {step + 1} of {MAP_TOUR.length}</p>
      <h3>{t.title}</h3>
      <p className="small tour-body">{t.body}</p>
      <div className="tour-actions">
        <button type="button" className="link" onClick={onClose}>Skip the tour</button>
        <span className="tour-nav">
          {step > 0 && <button type="button" className="btn" onClick={() => onStep(step - 1)}>Back</button>}
          <button type="button" className="btn primary" onClick={() => (last ? onClose() : onStep(step + 1))}>{last ? 'Got it' : 'Next'}</button>
        </span>
      </div>
    </section>
  );
}
