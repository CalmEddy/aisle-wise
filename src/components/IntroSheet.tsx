/**
 * The first-run welcome (and what ⓘ shows later): one promise and two clear
 * ways in. Everything else is taught where it's used, by the tour.
 */
import { Icon } from './Icon';
import { SheetClose } from './Dismiss';

export function IntroSheet({ onList, onShopping, onPractice, onClose }: {
  /** "Make a shopping list": start a list; the tour walks through the rest. */
  onList: () => void;
  /** "I'm shopping now": add the store first. */
  onShopping: () => void;
  /** Try the sample store, with nothing at stake. */
  onPractice: () => void;
  onClose: () => void;
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet intro-sheet" role="dialog" aria-label="How Aisle Wise works" onClick={(e) => e.stopPropagation()}>
        <SheetClose onClose={onClose} />
        <h2>Shop in one walk</h2>
        <p className="muted">Aisle Wise puts your list in the order you’ll pass things in <b>your</b> store.</p>
        <div className="intro-actions">
          <button className="btn primary wide" onClick={onList}><Icon name="list-checks" /> Make a shopping list</button>
          <button className="btn wide" onClick={onShopping}><Icon name="store" /> I’m shopping now</button>
          <button className="link" onClick={onPractice}>Practice with the sample store</button>
        </div>
      </div>
    </div>
  );
}
