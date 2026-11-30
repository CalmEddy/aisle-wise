import { useMemo, useState } from 'react';
import { chipChoices, choiceForCategory, type ChipChoice } from '../core/chips';
import type { Category } from '../core/types';
import { CategoryPicker } from './CategoryPicker';

/**
 * "What is it?": tap a department or category to name a part of the store. The
 * departments come first, then the aisle categories; **More…** opens the full
 * list for a subcategory.
 */
export function CategoryChips({ categories, looks, selected, onPick }: {
  categories: readonly Category[];
  looks: ReadonlyMap<string, { color?: string; icon?: string }>;
  /** The chosen chip's key ("dept:produce", "cat:snacks"). */
  selected?: string;
  onPick: (choice: ChipChoice) => void;
}) {
  const choices = useMemo(() => chipChoices(categories, looks), [categories, looks]);
  const depts = choices.filter((c) => c.kind === 'dept');
  const cats = choices.filter((c) => c.kind === 'category');
  const [more, setMore] = useState(false);
  const chip = (c: ChipChoice) => (
    <button key={c.key} type="button" className={`cat-chip-btn${selected === c.key ? ' active' : ''}`} aria-pressed={selected === c.key}
      style={c.color ? ({ '--cat': c.color } as React.CSSProperties) : undefined}
      onClick={() => onPick(c)}>
      <span aria-hidden="true">{c.icon}</span> {c.label}
    </button>
  );
  return (
    <div className="category-chips">
      <p className="muted small chips-head">Departments</p>
      <div className="chips wrap" role="group" aria-label="Departments">{depts.map(chip)}</div>
      <p className="muted small chips-head">Aisle goods</p>
      <div className="chips wrap" role="group" aria-label="Aisle goods">
        {cats.map(chip)}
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
