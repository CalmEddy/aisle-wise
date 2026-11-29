import { checklist, STARTER_ITEMS, type ChecklistContext, type TourStep } from '../core/tour';
import { Icon } from './Icon';

const TEXT: Record<TourStep, { title: string; body: string }> = {
  add: { title: 'Add three things you need', body: 'Tap one below, or type your own in the box at the bottom.' },
  sorted: { title: 'Your list is in walking order', body: 'It’s sorted for this store. A ≈ next to an item means the app is guessing where it is. Tap ≈ when it’s right.' },
  gotit: { title: 'Tick things off as you shop', body: 'When something’s in your cart, tick its box. We remember where you were, so next trip is faster.' },
  done: { title: 'That’s the idea', body: 'Each tick teaches the map. To fix a shelf, open Stores and tap it.' },
};

/** One coach card at a time, on the Shop screen. */
export function TourCard({ step, onAdd, onNext, onSkip }: {
  step: TourStep;
  /** Puts a starter item on the list. */
  onAdd: (name: string) => void;
  onNext: () => void;
  onSkip: () => void;
}) {
  const t = TEXT[step];
  const order: TourStep[] = ['add', 'sorted', 'gotit', 'done'];
  return (
    <section className="card tour-card" aria-label="Getting started" aria-live="polite">
      <p className="tour-step muted small">Getting started · {order.indexOf(step) + 1} of {order.length}</p>
      <h3>{t.title}</h3>
      <p className="small">{t.body}</p>
      {step === 'add' && (
        <div className="tour-chips" role="group" aria-label="Things to add">
          {STARTER_ITEMS.map((n) => <button key={n} type="button" className="chip" onClick={() => onAdd(n)}>+ {n}</button>)}
        </div>
      )}
      <div className="tour-actions">
        <button type="button" className="link" onClick={onSkip}>Skip the tour</button>
        {step !== 'add' && step !== 'gotit' && <button type="button" className="btn primary" onClick={onNext}>{step === 'done' ? 'Got it' : 'Next'}</button>}
      </div>
    </section>
  );
}

/** What's left to try, until it's all done or hidden. */
export function ChecklistCard({ context, showAfterTrip, onAction, onDismiss }: {
  context: ChecklistContext;
  /** Show the steps that only make sense after a first trip. */
  showAfterTrip: boolean;
  onAction: (id: 'store' | 'items' | 'trip' | 'confirm' | 'household') => void;
  onDismiss: () => void;
}) {
  const items = checklist(context).filter((i) => showAfterTrip || !i.afterTrip);
  const left = items.filter((i) => !i.done);
  if (!left.length) return null;
  return (
    <section className="card checklist-card" aria-label="Getting started checklist">
      <div className="checklist-head">
        <h3>Getting started</h3>
        <button type="button" className="link" onClick={onDismiss}>Hide</button>
      </div>
      <ul className="checklist">
        {items.map((i) => (
          <li key={i.id} className={i.done ? 'done' : ''}>
            <Icon name={i.done ? 'circle-check' : 'square'} />
            {i.done || i.id === 'trip' ? <span>{i.text}</span> : <button type="button" className="link" onClick={() => onAction(i.id)}>{i.text}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
