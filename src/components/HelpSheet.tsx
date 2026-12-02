import type { TourTrack } from '../core/tour';
import { Icon } from './Icon';
import { SheetClose } from './Dismiss';

/**
 * Help, from the ? at the top of every tab: replay the tour, bring back the
 * checklist, and short tips for the tools that are easy to miss.
 */
export function HelpSheet({ onTour, checklist, onClose }: {
  onTour: (track: TourTrack) => void;
  /** Bring the getting-started checklist back (shown when there's one to bring back). */
  checklist?: { folded: boolean; onShow: () => void };
  onClose: () => void;
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet help-sheet" role="dialog" aria-label="Help" onClick={(e) => e.stopPropagation()}>
        <SheetClose onClose={onClose} />
        <h2>Help</h2>
        <div className="help-actions">
          <button type="button" className="btn wide" onClick={() => { onTour('make'); onClose(); }}><Icon name="list-checks" /> Tour: making a list</button>
          <button type="button" className="btn wide" onClick={() => { onTour('shop'); onClose(); }}><Icon name="shopping-cart" /> Tour: shopping</button>
          {checklist && <button type="button" className="btn wide" onClick={() => { checklist.onShow(); onClose(); }}><Icon name="circle-check" /> {checklist.folded ? 'Show the getting-started checklist' : 'Getting-started checklist is showing'}</button>}
        </div>
        <h3>Making a list</h3>
        <ul className="help-tips">
          <li>Type the amount first: <b>2 milk</b>. Notes go in brackets: <b>flour (big bag)</b>.</li>
          <li>Add several at once with commas: <b>eggs, bread, 2 milk</b>.</li>
          <li><b>− / +</b> change how many; the mic adds by speaking.</li>
          <li><b>Buy again</b> lists what you buy often. The list name at the top has rename, copy and new lists.</li>
        </ul>
        <h3>Shopping</h3>
        <ul className="help-tips">
          <li>Tick an item when it’s in your cart, or swipe its row right. Swipe left for <b>Not sold here</b>.</li>
          <li><b>Got it</b> next to a suggestion puts that thing straight in your cart.</li>
          <li><b>≈</b> means the app is guessing where something is. Tap it to confirm.</li>
          <li>The sort control switches between nearest, category and A–Z.</li>
          <li><b>Finish trip</b> clears the cart. Anything you didn’t buy stays on the list.</li>
        </ul>
        <h3>The map</h3>
        <ul className="help-tips">
          <li>Open <b>Stores</b> and tap a shelf to turn it, move it, say what’s on it, or delete it.</li>
          <li><b>Edit map</b> is for drawing a whole store by hand.</li>
        </ul>
        <div className="sheet-actions"><span style={{ flex: 1 }} /><button className="btn primary" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}

/** The ? that opens Help. */
export function HelpButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`help-btn ${className}`} aria-label="Help" title="Help and tips" onClick={onClick}>
      <Icon name="circle-help" />
    </button>
  );
}
