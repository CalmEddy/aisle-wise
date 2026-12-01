import { footprint } from '../core/geometry';
import type { Area, Category, Place, Point, Shelf } from '../core/types';
import { useMemo } from 'react';
import { CategoryPicker } from './CategoryPicker';
import { CategoryChips } from './CategoryChips';
import { chipChoices, chipSelected, extraChoices, toggleChip, type ChipChoice } from '../core/chips';
import { ExtendCard } from './ExtendCard';
import type { Extension } from '../core/extend';
import { Icon } from './Icon';

/** Editing one shelf or area: label, what's stocked there, which side it's stocked from, fridge or freezer. (Turning, size, position and deleting are on the map.) */
export function PlacePanel({ place, onChange, usedElsewhere, categories, looks, due, onExtend, onKeep }: {
  place: Place;
  /** This shelf seems to run further than the map shows. */
  due?: Extension;
  onExtend?: (d: Extension) => void;
  onKeep?: (d: Extension) => void;
  onChange: (patch: Partial<Shelf> | Partial<Area>) => void;
  usedElsewhere: (categoryId: string) => string | undefined;
  categories: Category[];
  looks: Map<string, { color: string; icon: string }>;
}) {
  const isShelf = place.kind === 'shelf';
  // What was set by hand (the store as saved), and what it holds from items put here (worked out, not saved).
  const own = place.own ?? place.categories;
  const hides = place.hides ?? [];
  const learned = Object.entries(place.holds ?? {}).filter(([id]) => !own.includes(id));
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Deleted category';
  /** Sets what's here by hand; one taken off stays off (even if items of it are put here), one added comes back. */
  const setOwn = (ids: string[], temp?: Place['temp']) => {
    const gone = own.filter((c) => !ids.includes(c));
    // A cold kind (Frozen, Dairy) says fridge or freezer too, unless it's already set.
    onChange({ categories: ids, hides: [...hides.filter((h) => !ids.includes(h) && !gone.includes(h)), ...gone], ...(temp && !place.temp && { temp }) });
  };
  // Chips: tap to put a kind of thing on the shelf, tap again to take it off.
  const choices = useMemo(() => chipChoices(categories, looks), [categories, looks]);
  const selectedKeys = useMemo(() => new Set(choices.filter((c) => chipSelected(c, own)).map((c) => c.key)), [choices, own]);
  const extras = useMemo(() => extraChoices(own, choices, categories, looks), [own, choices, categories, looks]);
  const onChip = (c: ChipChoice) => { const r = toggleChip(own, c); setOwn(r.ids, r.temp); };
  const order = isShelf
    ? (place.orientation === 'vertical' ? 'top to bottom' : 'left to right')
    : (place.w >= place.h ? 'left to right' : 'top to bottom');

  return (
    <section className="card panel">
      {due && onExtend && onKeep && <ExtendCard compact due={due} onExtend={() => onExtend(due)} onKeep={() => onKeep(due)} />}
      <label className="field">
        <span>{isShelf ? 'Shelf label (shown on the shelf)' : 'Area label'}</span>
        <input value={place.baseLabel ?? place.label} onChange={(e) => onChange({ label: e.target.value })} placeholder={isShelf ? 'e.g. Pasta or 5A' : 'e.g. Bakery'} />
      </label>

      <div className="field">
        <span>What’s {isShelf ? 'on this shelf' : 'in this area'} <span className="muted">({order} on the map)</span></span>
        <CategoryChips categories={categories} looks={looks} selectedKeys={selectedKeys} extras={extras} hideEmpty onPick={onChip} />
        {own.length > 1 && (
          <details className="stock-order">
            <summary>Order along the {isShelf ? 'shelf' : 'area'} ({own.length})</summary>
            <CategoryList
              ids={own}
              onChange={(ids) => setOwn(ids)}
              categories={categories}
              looks={looks}
              usedElsewhere={usedElsewhere}
              addLabel={isShelf ? '+ Add to this shelf…' : '+ Add to this area…'}
              noAdd
            />
          </details>
        )}
        {learned.length > 0 && (
          <div className="holds">
            <span className="muted small">Holds, from items put here:</span>
            <ul className="holds-list">
              {learned.map(([id, n]) => (
                <li key={id}>
                  <span>{looks.get(id)?.icon} {nameOf(id)} <span className="muted small">({n} item{n === 1 ? '' : 's'})</span></span>
                  <button className="btn small" onClick={() => setOwn([...own, id])} aria-label={`Keep ${nameOf(id)}`}>Keep</button>
                  <button className="icon" onClick={() => onChange({ hides: [...hides.filter((h) => h !== id), id] })} aria-label={`Not here: ${nameOf(id)}`}><Icon name="x" /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {place.kind === 'shelf' && (
        <>
          <div className="field">
            <span>Stocked from</span>
            <div className="segmented" role="group" aria-label="Stocked from">
              {([undefined, 1, -1] as const).map((back) => {
                const v = place.orientation === 'vertical';
                const label = back === undefined ? 'Both sides'
                  : back === 1 ? (v ? 'Left only (wall on right)' : 'Top only (wall below)')
                    : (v ? 'Right only (wall on left)' : 'Bottom only (wall above)');
                return (
                  <button key={String(back)} className={place.back === back ? 'active' : ''} onClick={() => onChange({ back } as Partial<Shelf>)}>
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      <div className="field">
        <span>Kept</span>
        <div className="segmented" role="group" aria-label="Kept">
          {([undefined, 'chilled', 'frozen'] as const).map((t) => (
            <button key={String(t)} className={place.temp === t ? 'active' : ''} aria-pressed={place.temp === t} onClick={() => onChange({ temp: t })}>
              {t === undefined ? 'Room temperature' : <><Icon name={t === 'chilled' ? 'refrigerator' : 'snowflake'} /> {t === 'chilled' ? 'Fridge' : 'Freezer'}</>}
            </button>
          ))}
        </div>
      </div>

      <p className="muted small">Drag it on the map to move it, drag the handle to resize it. ⟳ turns it and 🗑 deletes it.</p>
    </section>
  );
}

/** An ordered list of category chips with reorder and remove, plus an add menu. */
function CategoryList({ ids, onChange, categories, looks, usedElsewhere, addLabel, noAdd }: {
  ids: string[];
  /** Only reorder and remove: adding is done with the chips. */
  noAdd?: boolean;
  onChange: (ids: string[]) => void;
  categories: Category[];
  looks: Map<string, { color: string; icon: string }>;
  usedElsewhere: (categoryId: string) => string | undefined;
  addLabel: string;
}) {
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Deleted category';
  const moveBy = (i: number, d: number) => {
    const next = [...ids];
    const [id] = next.splice(i, 1);
    next.splice(i + d, 0, id);
    onChange(next);
  };
  const available = categories.filter((c) => !ids.includes(c.id));
  return (
    <>
      <ol className="stock-list">
        {ids.map((id, i) => {
          const look = looks.get(id);
          return (
            <li key={id} className="row stock">
              <span className="cat-chip" style={{ '--cat': look?.color ?? '#999' } as React.CSSProperties}>
                <span aria-hidden="true">{look?.icon}</span> {nameOf(id)}
              </span>
              <button className="icon" onClick={() => moveBy(i, -1)} disabled={i === 0} aria-label={`Move ${nameOf(id)} earlier`}>↑</button>
              <button className="icon" onClick={() => moveBy(i, 1)} disabled={i === ids.length - 1} aria-label={`Move ${nameOf(id)} later`}>↓</button>
              <button className="icon" onClick={() => onChange(ids.filter((c) => c !== id))} aria-label={`Remove ${nameOf(id)}`}><Icon name="x" /></button>
            </li>
          );
        })}
        {ids.length === 0 && <li className="muted small">Nothing yet.</li>}
      </ol>
      {!noAdd && <CategoryPicker
        categories={available}
        onPick={(id) => id && onChange([...ids, id])}
        iconOf={(id) => looks.get(id)?.icon}
        note={(id) => { const where = usedElsewhere(id); return where ? `now on ${where}` : undefined; }}
        placeholder={addLabel}
        label={addLabel}
        clearOnPick
        topsOnly
      />}
    </>
  );
}

export function NumberField({ label, value, onChange, min = 1, max = 150 }: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label className="field number">
      <span>{label}</span>
      <div className="stepper">
        <button type="button" onClick={() => onChange(clamp(value - 1, min, max))} aria-label={`Less ${label}`}><Icon name="minus" /></button>
        <input
          type="number"
          inputMode="numeric"
          value={value}
          min={min}
          max={max}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10);
            if (!Number.isNaN(v)) onChange(clamp(v, min, max));
          }}
        />
        <button type="button" onClick={() => onChange(clamp(value + 1, min, max))} aria-label={`More ${label}`}>+</button>
      </div>
    </label>
  );
}

/** Where the resize handle sits: the far end of a shelf, or an area's bottom-right corner. */
/** Where the resize handle sits on a place (its far corner or end). */
export function handlePoint(p: Place): Point {
  const f = footprint(p);
  if (p.kind === 'area') return { x: f.x + f.w, y: f.y + f.h };
  return p.orientation === 'vertical' ? { x: f.x + 0.5, y: f.y + f.h } : { x: f.x + f.w, y: f.y + 0.5 };
}

export function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}
