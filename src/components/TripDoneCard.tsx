import type { ReactNode } from 'react';
import type { LayoutQuestion } from '../core/learn';
import { LayoutQuestionCard } from './LayoutQuestionCard';
import { Icon } from './Icon';

/**
 * Everything's in the cart: how the trip went, what to get elsewhere, any
 * "ask later" items to place, the layout question, and clearing the cart.
 */
export function TripDoneCard({ inCart, minutes, elsewhere, toPlace, onReview, question, onAnswer, onClear, otherLists = [], onShopList, door, extend, walls }: {
  inCart: number;
  /** First to last check-off, if known. */
  minutes?: number;
  /** Things this store doesn't sell (they stay on the list). */
  elsewhere: string[];
  /** Things checked off with "ask later". */
  toPlace: string[];
  onReview: () => void;
  question?: LayoutQuestion;
  onAnswer: (option: number | undefined) => void;
  onClear: () => void;
  /** Other lists that still have things to buy. */
  otherLists?: { id: string; name: string; toBuy: number }[];
  onShopList?: (id: string) => void;
  /** "Where's the door?", asked once per store. */
  door?: ReactNode;
  /** "Is this shelf longer?" */
  extend?: ReactNode;
  /** Offer the departments screen (once a few departments are known). */
  walls?: () => void;
}) {
  return (
    <section className="card trip-done-card" aria-label="Trip done">
      <h3><Icon name="circle-check" /> All done – head to checkout</h3>
      <p className="muted small">
        {inCart} item{inCart === 1 ? '' : 's'} in your cart
        {minutes !== undefined && minutes >= 1 ? ` · shopped in ${minutes} min` : ''}
      </p>
      {elsewhere.length > 0 && <p className="small">Get elsewhere: {elsewhere.join(', ')}</p>}
      <button className="btn primary wide" onClick={onClear}>Finish trip · clear cart</button>
      {elsewhere.length > 0 && <p className="muted small">Things to get elsewhere stay on your list for next time.</p>}
      {(toPlace.length > 0 || question || door || extend || walls) && (
        <div className="trip-optional" role="group" aria-label="Optional: help the map">
          <p className="muted small"><Icon name="sparkles" /> Optional: help the map for next time</p>
          {toPlace.length > 0 && (
            <button className="btn wide" onClick={onReview}>
              <Icon name="map-pin" /> Say where {toPlace.length === 1 ? toPlace[0] : `${toPlace.length} things`} {toPlace.length === 1 ? 'was' : 'were'}
            </button>
          )}
          {question && <LayoutQuestionCard compact question={question} onAnswer={onAnswer} />}
          {door}
          {extend}
          {walls && <button className="btn wide" onClick={walls}><Icon name="map" /> Fine-tune departments on the map</button>}
        </div>
      )}
      {otherLists.length > 0 && onShopList && (
        <div className="trip-other-lists">
          <p className="muted small">Still to buy on another list:</p>
          {otherLists.map((l) => (
            <button key={l.id} className="btn wide" onClick={() => onShopList(l.id)}>
              Shop “{l.name}” · {l.toBuy} to buy
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
