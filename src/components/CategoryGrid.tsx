import { useState } from 'react';
import { inWalkingOrder } from '../core/taxonomy';
import type { Catalog } from '../core/catalog';
import type { Category } from '../core/types';
import { CategoryPicker } from './CategoryPicker';
import { SheetClose } from './Dismiss';
import { Icon } from './Icon';

/**
 * The one way to choose a category: chips for the likeliest ones (best guess
 * first, marked), **Search** to find any of them, **+ New** to make one on the
 * spot. Used for filing items (one or many) and for choosing what a
 * subcategory sits under, so it looks and works the same every time.
 */
export function CategoryGrid({ catalog, ids, guess, current, look, onPick, onCreate, none, searchOpen, topsOnly, exclude }: {
  catalog: Catalog;
  /** Chips to show, best first. */
  ids: string[];
  /** The best guess among them, if there is one. */
  guess?: string;
  /** The category it is in now (shown chosen). */
  current?: string;
  look: (id: string) => { color?: string; icon?: string } | undefined;
  onPick: (categoryId: string) => void;
  /** Makes a category and chooses it. Leave out where a new one makes no sense. */
  onCreate?: (name: string, parent?: string) => void;
  /** One more way out, e.g. "No category" or "Make its own top-level category". */
  none?: { label: string; onPick: () => void };
  /** Start with the search box open. */
  searchOpen?: boolean;
  /** Search only the top-level categories. */
  topsOnly?: boolean;
  /** Categories left out of the search. */
  exclude?: string[];
}) {
  const [search, setSearch] = useState(!!searchOpen);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const tops: Category[] = inWalkingOrder(catalog.tops());

  const nameOf = (id: string) => catalog.categoryById.get(id)?.name ?? id;
  const hint = (id: string) => {
    const top = catalog.topOf(id);
    return top && top !== id ? catalog.categoryById.get(top)?.name : undefined;
  };

  const create = () => {
    const n = name.trim();
    if (!n || !onCreate) return;
    onCreate(n, parent || undefined);
    setName('');
    setAdding(false);
  };

  return (
    <div className="category-chips cat-grid">
      <div className="chips wrap" role="group" aria-label="Pick a category">
        {ids.map((id) => {
          const l = look(id);
          const isCurrent = id === current;
          return (
            <button
              key={id}
              type="button"
              className={`cat-chip-btn${id === guess && !isCurrent ? ' guess' : ''}${isCurrent ? ' active' : ''}`}
              aria-pressed={current !== undefined ? isCurrent : undefined}
              style={l?.color ? ({ '--cat': l.color } as React.CSSProperties) : undefined}
              title={hint(id) ? `${nameOf(id)} · ${hint(id)}` : undefined}
              onClick={() => onPick(id)}
            >
              <span aria-hidden="true">{l?.icon ?? '·'}</span> {nameOf(id)}
              {id === guess && !isCurrent && <span className="guess-mark"> · best guess</span>}
            </button>
          );
        })}
        <button type="button" className="cat-chip-btn more" aria-expanded={search} onClick={() => setSearch((m) => !m)}>Search</button>
        {onCreate && (
          <button type="button" className="cat-chip-btn new" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            <Icon name="plus" /> New
          </button>
        )}
        {none && <button type="button" className="cat-chip-btn none" onClick={none.onPick}>{none.label}</button>}
      </div>
      {search && (
        <CategoryPicker
          categories={catalog.categories}
          onPick={(id) => { if (id) onPick(id); }}
          iconOf={(id) => look(id)?.icon}
          label="Find a category"
          placeholder="Type to search…"
          topsOnly={topsOnly}
          exclude={exclude}
          clearOnPick
          autoFocus
        />
      )}
      {adding && onCreate && (
        <form className="cat-new" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New category name"
            aria-label="New category name"
            autoFocus
          />
          <select value={parent} onChange={(e) => setParent(e.target.value)} aria-label="New category goes under">
            <option value="">Top level</option>
            {tops.map((t) => <option key={t.id} value={t.id}>Under {t.name}</option>)}
          </select>
          <button type="submit" className="btn primary" disabled={!name.trim()}>Add &amp; choose</button>
        </form>
      )}
    </div>
  );
}

/** A window around the chooser, for filing several items or choosing a parent. */
export function CategorySheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet cat-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <SheetClose onClose={onClose} />
        <h2>{title}</h2>
        {children}
        <div className="sheet-actions">
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
