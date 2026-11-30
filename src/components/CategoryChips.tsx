import { useMemo, useState } from 'react';
import { chipChoices, choiceForCategory, type ChipChoice } from '../core/chips';
import type { Category } from '../core/types';
import { CategoryPicker } from './CategoryPicker';

/**
 * "What is it?": tap a department or category to name a part of the store. The
 * departments come first, then the aisle categories; **More…** opens the full
 * list for a subcategory.
 */
export function CategoryChips({ categories, looks, selected, selectedKeys, placedKeys, extras, hideEmpty, onPick }: {
  categories: readonly Category[];
  looks: ReadonlyMap<string, { color?: string; icon?: string }>;
  /** The chosen chip's key ("dept:produce", "cat:snacks"), when one is chosen. */
  selected?: string;
  /** Chips that are on, when several can be (saying what's on a shelf). */
  selectedKeys?: ReadonlySet<string>;
  /** Chips whose kind is already on the map (shown with a ✓, so what's missing stands out). */
  placedKeys?: ReadonlySet<string>;
  /** Extra chips already on (subcategories added with More…), shown with the others so they can come off. */
  extras?: readonly ChipChoice[];
  /** Leave out chips that stock nothing (Floral), for places that are about what's stocked. */
  hideEmpty?: boolean;
  onPick: (choice: ChipChoice) => void;
}) {
  const choices = useMemo(() => chipChoices(categories, looks).filter((c) => !hideEmpty || c.categories.length > 0), [categories, looks, hideEmpty]);
  const depts = choices.filter((c) => c.kind === 'dept');
  const cats = choices.filter((c) => c.kind === 'category');
  const [more, setMore] = useState(false);
  const isOn = (c: ChipChoice) => selected === c.key || !!selectedKeys?.has(c.key);
  const chip = (c: ChipChoice, on = isOn(c)) => (
    <button key={`${on ? 'on:' : ''}${c.key}`} type="button" className={`cat-chip-btn${on ? ' active' : ''}${placedKeys?.has(c.key) ? ' placed' : ''}`} aria-pressed={on}
      title={placedKeys?.has(c.key) ? 'Already on the map' : undefined}
      style={c.color ? ({ '--cat': c.color } as React.CSSProperties) : undefined}
      onClick={() => onPick(c)}>
      <span aria-hidden="true">{c.icon}</span> {c.label}{placedKeys?.has(c.key) && <span className="placed-mark" aria-label=" (already on the map)"> ✓</span>}
    </button>
  );
  return (
    <div className="category-chips">
      <p className="muted small chips-head">Departments</p>
      <div className="chips wrap" role="group" aria-label="Departments">{depts.map((c) => chip(c))}</div>
      <p className="muted small chips-head">Aisle goods</p>
      <div className="chips wrap" role="group" aria-label="Aisle goods">
        {cats.map((c) => chip(c))}
        {extras?.map((c) => chip(c, true))}
        <button type="button" className="cat-chip-btn more" aria-expanded={more} onClick={() => setMore((m) => !m)}>More…</button>
      </div>
      {more && (
        <CategoryPicker
          categories={categories}
          onPick={(id) => {
            const cat = categories.find((c) => c.id === id);
            if (cat) { onPick(choiceForCategory(cat, looks)); setMore(false); }
          }}
          iconOf={(id) => looks.get(id)?.icon ?? categories.find((c) => c.id === id)?.icon}
          label="Find another category"
          placeholder="Find another category…"
          clearOnPick
          autoFocus
        />
      )}
    </div>
  );
}
