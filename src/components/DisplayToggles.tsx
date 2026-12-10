import type { Display, ListSort, ListsEditSort } from '../display';
import { resolveItemsGroupByCategory, resolveListSort, resolveListsEditSort } from '../display';
import { Icon, type IconName } from './Icon';

type SortOption<T extends string> = { id: T; icon: IconName; word: string; label: string };

/**
 * All the ways to order a list, side by side, with the current one marked.
 * (Replaces the single button that cycled through them.)
 */
function SortSegment<T extends string>({ options, value, onPick, name = 'Sort' }: {
  options: SortOption<T>[];
  value: T;
  onPick: (id: T) => void;
  name?: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={name}>
      <span className="seg-name" aria-hidden="true">{name}</span>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          aria-label={o.label}
          title={o.label}
          className={`seg-btn${o.id === value ? ' on' : ''}`}
          onClick={() => onPick(o.id)}
        >
          <Icon name={o.icon} />
          <span>{o.word}</span>
        </button>
      ))}
    </div>
  );
}

const SORTS: SortOption<ListSort>[] = [
  { id: 'nearest', icon: 'locate-fixed', word: 'Nearest', label: 'Sort nearest first' },
  { id: 'category', icon: 'tag', word: 'Category', label: 'Sort by category' },
  { id: 'alpha', icon: 'arrow-down-a-z', word: 'A–Z', label: 'Sort alphabetically' },
];

/** Shop list order: nearest, category or A–Z. Sits by the add box so it is easy to reach. */
export function ListSortToggle({ display, setDisplay }: {
  display: Display;
  setDisplay: (fn: (d: Display) => Display) => void;
}) {
  return <SortSegment options={SORTS} value={resolveListSort(display)} onPick={(id) => setDisplay((d) => ({ ...d, listSort: id }))} />;
}

type ItemsViewId = 'grouped' | 'alpha';
const ITEM_VIEWS: SortOption<ItemsViewId>[] = [
  { id: 'grouped', icon: 'layers', word: 'By category', label: 'Show by category' },
  { id: 'alpha', icon: 'arrow-down-a-z', word: 'A–Z', label: 'Show A–Z' },
];

/** Grocery Items: grouped by category (in walking order) or one A–Z list. */
export function ItemsViewToggle({ display, setDisplay }: {
  display: Display;
  setDisplay: (fn: (d: Display) => Display) => void;
}) {
  const grouped = resolveItemsGroupByCategory(display);
  return (
    <SortSegment
      name="View"
      options={ITEM_VIEWS}
      value={grouped ? 'grouped' : 'alpha'}
      onPick={(id) => setDisplay((d) => ({ ...d, itemsGroupByCategory: id === 'grouped', itemsSort: id === 'grouped' ? 'category' : 'alpha' }))}
    />
  );
}

const LISTS_EDIT_SORTS: SortOption<ListsEditSort>[] = [
  { id: 'entry', icon: 'list-ordered', word: 'Added', label: 'Sort by order of entry' },
  { id: 'category', icon: 'tag', word: 'Category', label: 'Sort by category' },
  { id: 'alpha', icon: 'arrow-down-a-z', word: 'A–Z', label: 'Sort alphabetically' },
  { id: 'walk', icon: 'map-pin', word: 'Walk', label: 'Sort in walking order for a store' },
];

/** Setup → Lists edit order: order added, category or A–Z. */
export function ListsEditSortToggle({ display, setDisplay }: {
  display: Display;
  setDisplay: (fn: (d: Display) => Display) => void;
}) {
  return <SortSegment options={LISTS_EDIT_SORTS} value={resolveListsEditSort(display)} onPick={(id) => setDisplay((d) => ({ ...d, listsEditSort: id }))} />;
}
