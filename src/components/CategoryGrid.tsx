import { useState } from 'react';
import { inWalkingOrder } from '../core/taxonomy';
import type { Catalog } from '../core/catalog';
import type { Category } from '../core/types';
import { CategoryPicker } from './CategoryPicker';
import { Icon } from './Icon';

/**
 * A grid of category chips for filing one item: the best guess first (marked),
 * then the categories most items are in. "More…" searches them all; "+ New"
 * makes a category (or a subcategory under one) and files the item in it.
 */
export function CategoryGrid({ catalog, ids, guess, look, onPick, onCreate }: {
  catalog: Catalog;
  /** Chips to show, best first. */
  ids: string[];
  /** The best guess among them, if there is one. */
  guess?: string;
  look: (id: string) => { color?: string; icon?: string } | undefined;
  onPick: (categoryId: string) => void;
  /** Makes a category and files the item in it. */
  onCreate: (name: string, parent?: string) => void;
}) {
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const tops: Category[] = inWalkingOrder(catalog.tops());

  const nameOf = (id: string) => {
    const c = catalog.categoryById.get(id);
    return c?.name ?? id;
  };
  const hint = (id: string) => {
    const top = catalog.topOf(id);
    return top && top !== id ? catalog.categoryById.get(top)?.name : undefined;
  };

  const create = () => {
    const n = name.trim();
    if (!n) return;
    onCreate(n, parent || undefined);
    setName('');
    setAdding(false);
  };

  return (
    <div className="category-chips cat-grid">
      <div className="chips wrap" role="group" aria-label="Pick a category">
        {ids.map((id) => {
          const l = look(id);
          return (
            <button
              key={id}
              type="button"
              className={`cat-chip-btn${id === guess ? ' guess' : ''}`}
              style={l?.color ? ({ '--cat': l.color } as React.CSSProperties) : undefined}
              title={hint(id) ? `${nameOf(id)} · ${hint(id)}` : undefined}
              onClick={() => onPick(id)}
            >
              <span aria-hidden="true">{l?.icon ?? '·'}</span> {nameOf(id)}
              {id === guess && <span className="guess-mark"> · best guess</span>}
            </button>
          );
        })}
        <button type="button" className="cat-chip-btn more" aria-expanded={more} onClick={() => setMore((m) => !m)}>More…</button>
        <button type="button" className="cat-chip-btn new" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
          <Icon name="plus" /> New
        </button>
      </div>
      {more && (
        <CategoryPicker
          categories={catalog.categories}
          onPick={(id) => { if (id) onPick(id); }}
          iconOf={(id) => look(id)?.icon}
          label="Find a category"
          placeholder="Find a category…"
          clearOnPick
          autoFocus
        />
      )}
      {adding && (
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
          <button type="submit" className="btn primary" disabled={!name.trim()}>Add &amp; file</button>
        </form>
      )}
    </div>
  );
}
