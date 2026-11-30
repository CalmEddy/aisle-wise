import type { ReactNode } from 'react';
import { checklist, progress, STARTER_ITEMS, type ChecklistContext, type TourStep, type TourTrack } from '../core/tour';
import { Icon } from './Icon';

/** What the "Say how many" step adds when you tap Try it. */
const TRY_IT = ['2 apples', 'eggs (large)'];

/** What each step says. The list-making steps are about the add box and the list rows; the rest are about shopping. */
const TEXT: Record<TourStep, { title: string; body: ReactNode }> = {
  add: { title: 'Add three things you need', body: <>Tap one, or type your own.</> },
  amounts: {
    title: 'Say how many',
    body: (
      <>
        <p>Type the amount first: <b>2 milk</b>.</p>
        <p>Put a note in brackets: <b>flour (big bag)</b>.</p>
        <p>Add several at once with commas: <b>eggs, bread, 2 milk</b>.</p>
      </>
    ),
  },
  tools: {
    title: 'Handy list tools',
    body: (
      <ul className="tour-tools">
        <li><b>− / +</b> change how many.</li>
        <li><Icon name="trash-2" /> takes a thing off the list.</li>
        <li><Icon name="mic" /> adds by speaking.</li>
        <li><b>Buy again</b> lists what you buy often.</li>
        <li>The list name at the top: rename, copy or start more lists.</li>
      </ul>
    ),
  },
  sorted: { title: 'Your list is in walking order', body: <>It’s sorted for this store. A ≈ next to an item means the app is guessing where it is. Tap ≈ when it’s right.</> },
  gotit: { title: 'At the store, tick things off', body: <>Tick an item when it goes in your cart, or swipe its row right. We remember where you were, so next trip is faster.</> },
  done: { title: 'That’s the idea', body: <>Each tick teaches the map. To fix a shelf, open Stores and tap it. Help (?) is always at the top.</> },
};

/** One coach card at a time. Every card has a Next; the ones that wait for you to do something also move on by themselves. */
export function TourCard({ step, track, onAddNames, onType, onNext, onSkip }: {
  step: TourStep;
  track: TourTrack;
  /** Puts things on the list (a starter chip, or the "try it" example). */
  onAddNames: (names: string[]) => void;
  /** Takes the person to the add box. */
  onType: () => void;
  onNext: () => void;
  onSkip: () => void;
}) {
  const t = TEXT[step];
  const { at, of } = progress(step, track);
  const nextLabel = step === 'tools' ? 'Start shopping' : step === 'done' ? 'Got it' : 'Next';
  return (
    <section className="card tour-card" aria-label="Getting started" aria-live="polite">
      <p className="tour-step muted small">Getting started · {at} of {of}</p>
      <h3>{t.title}</h3>
      <div className="small tour-body">{t.body}</div>
      {step === 'add' && (
        <div className="tour-chips" role="group" aria-label="Things to add">
          {STARTER_ITEMS.map((n) => <button key={n} type="button" className="chip" onClick={() => onAddNames([n])}>+ {n}</button>)}
          <button type="button" className="chip" onClick={onType}><Icon name="pencil" /> Type my own</button>
        </div>
      )}
      {step === 'amounts' && (
        <div className="tour-chips">
          <button type="button" className="chip" onClick={() => onAddNames(TRY_IT)}>Try it: add “{TRY_IT.join(', ')}”</button>
        </div>
      )}
      <div className="tour-actions">
        <button type="button" className="link" onClick={onSkip}>Skip the tour</button>
        <button type="button" className="btn primary" onClick={onNext}>{nextLabel}</button>
      </div>
    </section>
  );
}

/** What's left to try, until it's all done. "Hide" folds it into one line; tap that to open it again. */
export function ChecklistCard({ context, showAfterTrip, folded, onAction, onFold, onUnfold }: {
  context: ChecklistContext;
  /** Show the steps that only make sense after a first trip. */
  showAfterTrip: boolean;
  /** Folded into a single line. */
  folded: boolean;
  onAction: (id: 'store' | 'items' | 'trip' | 'confirm' | 'household') => void;
  onFold: () => void;
  onUnfold: () => void;
}) {
  const items = checklist(context).filter((i) => showAfterTrip || !i.afterTrip);
  const left = items.filter((i) => !i.done);
  if (!left.length) return null;
  if (folded) {
    return (
      <button type="button" className="checklist-bar" aria-expanded="false" onClick={onUnfold}>
        <Icon name="list-checks" /> <span>Getting started · {left.length} to go</span> <Icon name="chevron-down" />
      </button>
    );
  }
  return (
    <section className="card checklist-card" aria-label="Getting started checklist">
      <div className="checklist-head">
        <h3>Getting started</h3>
        <button type="button" className="link" onClick={onFold}>Hide</button>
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
