import { useEffect, useMemo, useRef, useState } from 'react';
import { chipChoices, choiceForCategory, tempFor, type ChipChoice } from '../core/chips';
import { exactKey, exactSpotAt, sectionShapes, footprint, runsAlongX } from '../core/geometry';
import {
  alongPlace, describeDrop, dropAt, moveSection, placesStocking, putOn, restockOffer, sectionIndexAt, spansOf, strandedOn, takeOff,
  type Drop, type Moved,
} from '../core/stock';
import { stocks, topOf, type ParentFn } from '../core/taxonomy';
import type { Category, Place, Product, StoreLayout } from '../core/types';
import { placeUnder, StoreMap, toGrid } from './StoreMap';
import { CategoryPicker } from './CategoryPicker';
import { Icon } from './Icon';
import { placeIdOf } from '../core/holdings';
import { useMapZoom } from './useMapZoom';
import { ZoomButtons } from './ZoomButtons';
import { StockTour, STOCK_TOUR } from './StockTour';
import { lockScrollWhilePointerDown } from '../touchGuard';

/** An item on a shopping list that can be dropped on a shelf (it has a master-list entry to save the place on). */
export interface StockItem {
  /** The master-list item's id (where the saved place goes). */
  productId: string;
  name: string;
  /** Its kind (category id), when it has one. */
  kind?: string;
  /** Whether it has a place in this store already. */
  placed: boolean;
}

/** What is being carried: a category or a list item from the tray, or a section lifted off a shelf. */
type Source = { kind: 'chip'; choice: ChipChoice } | { kind: 'item'; item: StockItem } | { kind: 'section'; placeId: string; index: number };
/** Where it would land: on a place (`at` is the map position, for an item's exact spot). */
type Target = { kind: 'place'; placeId: string; drop: Drop; at: { x: number; y: number }; t: number } | { kind: 'tray' };

/** What the tray offers. */
type Tab = 'kinds' | 'items';
const sourceKey = (s: Source | undefined) => (s?.kind === 'chip' ? s.choice.key : s?.kind === 'item' ? `item:${s.item.productId}` : undefined);

/** The item a drop saved, to put on the shelf along with the shelf's change. */
export interface DroppedItem { productId: string; key: string }

/**
 * Stock the shelves, on the map. The categories wait in a tray under the map: drag one onto a shelf (onto a section
 * to take its place, between sections to add it), or tap one and then tap the shelf, over and over. Drag a section
 * to swap it with another or move it to another shelf; drop it back on the tray to take it off.
 */
export function StockEditor({ layout, products, categories, looks, parent, start, items, tour, onEditMap, onApply, onDone }: {
  /** The store as the app reads it (sections worked out from the items put there). */
  layout: StoreLayout;
  products: readonly Product[];
  categories: readonly Category[];
  looks: ReadonlyMap<string, { color: string; icon: string }>;
  parent: ParentFn;
  /** A blank store starts with these chips (what's on the lists, or the most common), not all of them; More… finds the rest. */
  start?: { choices: ChipChoice[]; counts: ReadonlyMap<string, number> };
  /** Items on the lists, to drop on shelves. */
  items?: readonly StockItem[];
  /** Show the first-use tour (it can always be opened again from the header). */
  tour?: boolean;
  /** Leaves for Edit map. */
  onEditMap?: () => void;
  /** Changes places, and says what happened (for the Undo message), which items lose their saved spot, and the item dropped (its place is saved). */
  onApply: (patches: Moved, note: string, forgetSpots: string[], dropped?: DroppedItem) => void;
  onDone: () => void;
}) {
  const nameOf = (id: string | undefined) => (id === undefined ? '' : categories.find((c) => c.id === id)?.name ?? 'Deleted category');
  const iconOf = (id: string) => looks.get(id)?.icon ?? categories.find((c) => c.id === id)?.icon;
  const choices = useMemo(() => start?.choices ?? chipChoices(categories, looks).filter((c) => c.categories.length > 0), [start, categories, looks]);
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<Tab>('kinds');
  /** The tour card's step (unset: closed). */
  const [tourStep, setTourStep] = useState<number | undefined>(tour ? 0 : undefined);
  /** Tapped, waiting for a tap on the map. */
  const [picked, setPicked] = useState<Source>();
  /** Tapped on the map: the section whose card is open. */
  const [sel, setSel] = useState<{ placeId: string; index: number }>();
  const [drag, setDrag] = useState<{ source: Source; x: number; y: number; over?: Target }>();

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const svgRef = useRef<SVGSVGElement>(null);
  const press = useRef<{ source: Source | undefined; x: number; y: number; id: number; dragging: boolean } | null>(null);
  /** A pan or pinch just ended: the tap that follows it doesn't count. */
  const ignoreTap = useRef(false);
  const zoom = useMapZoom(svgRef, layout.width, layout.height, {
    // One finger pans the zoomed map, unless it started on a section (that's a drag of the section) or a chip.
    canPan: () => !press.current?.source,
    onGesture: () => { press.current = null; setDrag(undefined); },
    onPanned: () => { ignoreTap.current = true; setTimeout(() => { ignoreTap.current = false; }, 0); },
  });
  const live = useRef({ picked, apply: (_s: Source, _t: Target, _label?: string) => {}, tap: (_s: Source | undefined, _x: number, _y: number) => {} });

  const labelOf = (s: Source): string => {
    if (s.kind === 'chip') return s.choice.label;
    if (s.kind === 'item') return s.item.name;
    const p = layout.places.find((x) => x.id === s.placeId);
    return nameOf(p?.categories[s.index]);
  };
  const iconFor = (s: Source): string | undefined => {
    if (s.kind === 'chip') return s.choice.icon;
    if (s.kind === 'item') return s.item.kind ? iconOf(topOf(s.item.kind)) : undefined;
    const p = layout.places.find((x) => x.id === s.placeId);
    return p ? iconOf(p.categories[s.index]) : undefined;
  };
  const colorFor = (s: Source): string | undefined => {
    if (s.kind === 'chip') return s.choice.color;
    if (s.kind === 'item') return s.item.kind ? looks.get(topOf(s.item.kind))?.color : undefined;
    const p = layout.places.find((x) => x.id === s.placeId);
    return p ? looks.get(p.categories[s.index])?.color : undefined;
  };

  /** The place under a screen point, and how far along it the point is. */
  function placeAtPoint(x: number, y: number): { place: Place; t: number; g: { x: number; y: number } } | undefined {
    const el = document.elementFromPoint(x, y);
    const svg = el?.closest('svg.map') as SVGSVGElement | null;
    if (!svg || svg !== svgRef.current) return undefined;
    const g = toGrid(svg, x, y);
    const place = placeUnder(layoutRef.current, g.x, g.y);
    return place ? { place, t: alongPlace(place, g.x, g.y), g: { x: g.x, y: g.y } } : undefined;
  }

  /** What a screen point is over: a place and where on it, or the tray. */
  function targetAt(x: number, y: number): Target | undefined {
    if (document.elementFromPoint(x, y)?.closest('[data-stock-tray]')) return { kind: 'tray' };
    const at = placeAtPoint(x, y);
    return at && { kind: 'place', placeId: at.place.id, drop: dropAt(at.place, at.t), at: at.g, t: at.t };
  }

  /**
   * What a drop of `source` means. While setting a store up, a kind or an item dropped on a section goes beside it
   * (on the nearer side), so a shelf can hold several: there's nothing guessed to replace. Swapping is done by
   * dragging a section onto another.
   */
  function targetFor(x: number, y: number, source: Source | undefined): Target | undefined {
    const target = targetAt(x, y);
    // A section let go anywhere but on a shelf comes off, like an item dragged off the list.
    if (source?.kind === 'section' && !target) return { kind: 'tray' };
    if (!start || !source || source.kind === 'section' || target?.kind !== 'place' || target.drop.kind !== 'replace') return target;
    const place = layoutRef.current.places.find((p) => p.id === target.placeId);
    const span = place && spansOf(place)[target.drop.index];
    if (!span) return target;
    return { ...target, drop: { kind: 'insert', index: target.t < (span.from + span.to) / 2 ? target.drop.index : target.drop.index + 1 } };
  }

  /** Puts what's carried down, and tells the app what changed. */
  live.current.apply = (source, target) => {
    const l = layoutRef.current;
    const patches: Moved = {};
    let note = '';
    if (source.kind === 'item') {
      if (target.kind !== 'place') return;
      const to = l.places.find((p) => p.id === target.placeId);
      if (!to) return;
      // The exact spot is saved; the shelf takes the item's kind if nothing on it stocks that.
      const key = exactKey(to.id, exactSpotAt(to, target.at.x, target.at.y));
      const kind = source.item.kind;
      const offer = to.categories.length ? restockOffer(to, key, kind, parent) : undefined;
      const patch = offer?.patch ?? (kind && !to.categories.length ? putOn(to, { kind: 'insert', index: 0 }, [kind], tempFor([kind])) : undefined);
      if (patch) patches[to.id] = patch;
      note = `${source.item.name} saved on ${to.label || 'the shelf'}${patch && kind ? `, with ${nameOf(kind)} added there` : ''}.`;
      onApply(patches, note, [], { productId: source.item.productId, key });
      setSel(undefined);
      return;
    }
    if (target.kind === 'tray') {
      if (source.kind !== 'section') return;
      const from = l.places.find((p) => p.id === source.placeId);
      if (!from) return;
      patches[from.id] = takeOff(from, source.index);
      note = `${nameOf(from.categories[source.index])} taken off ${from.label || 'the shelf'}.`;
    } else {
      const to = l.places.find((p) => p.id === target.placeId);
      if (!to) return;
      if (source.kind === 'chip') {
        patches[to.id] = putOn(to, target.drop, source.choice.categories, source.choice.temp);
        note = `${describeDrop(to, target.drop, nameOf, source.choice.label)} on ${to.label || 'the shelf'}.`;
        const elsewhere = placesStocking(l, source.choice).filter((p) => p.id !== to.id);
        if (elsewhere.length) note += ` Also on ${elsewhere.slice(0, 2).map((p) => p.label || 'a shelf').join(' and ')}.`;
      } else {
        const from = l.places.find((p) => p.id === source.placeId);
        if (!from) return;
        const moved = moveSection(from, source.index, to, target.drop);
        if (!Object.keys(moved).length) return;
        Object.assign(patches, moved);
        const what = nameOf(from.categories[source.index]);
        note = from.id === to.id
          ? `${what} moved on ${to.label || 'the shelf'}.`
          : target.drop.kind === 'replace'
            ? `${what} and ${nameOf(to.categories[target.drop.index])} swapped places.`
            : `${what} moved to ${to.label || 'the shelf'}.`;
      }
    }
    // Items saved on a shelf for something no longer there go by their kind again.
    const forget = new Set<string>();
    for (const [id, patch] of Object.entries(patches)) {
      const place = l.places.find((p) => p.id === id);
      if (place) for (const p of strandedOn(l.id, place, patch.categories, products, parent)) forget.add(p.id);
    }
    if (forget.size) note += ` ${forget.size} item${forget.size === 1 ? '' : 's'} saved there will follow ${forget.size === 1 ? 'its' : 'their'} kind instead.`;
    onApply(patches, note, [...forget]);
    // A section that moved is still the one selected.
    if (source.kind === 'section' && target.kind === 'place' && target.placeId === source.placeId) {
      const i = target.drop.kind === 'replace' ? target.drop.index : target.drop.index > source.index ? target.drop.index - 1 : target.drop.index;
      setSel({ placeId: source.placeId, index: i });
    } else if (source.kind === 'section' && target.kind === 'tray') setSel({ placeId: source.placeId, index: -1 });
    else setSel(undefined);
    // Whatever was picked up is put down once: it doesn't stay active to be put on the next shelf too.
    setPicked(undefined);
  };

  /** A tap that wasn't a drag: on a chip, pick it up; on the map, put what's picked down or open a section. */
  live.current.tap = (source, x, y) => {
    const picked = live.current.picked;
    if (source?.kind === 'chip' || source?.kind === 'item') {
      const same = !!picked && sourceKey(picked) === sourceKey(source);
      setPicked(same ? undefined : source);
      setSel(undefined);
      return;
    }
    const target = targetFor(x, y, picked);
    if (target?.kind === 'place' && picked) { live.current.apply(picked, target); return; }
    if (target?.kind !== 'place') { setSel(undefined); if (picked?.kind === 'section') setPicked(undefined); return; }
    const at = placeAtPoint(x, y)!;
    setSel({ placeId: at.place.id, index: sectionIndexAt(at.place, at.t) ?? -1 });
  };
  live.current.picked = picked;

  // One press at a time, followed on the window so it keeps going when the finger leaves the thing it started on.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) return;
      if (!p.source) return;
      p.dragging = true;
      setDrag({ source: p.source, x: e.clientX, y: e.clientY, over: targetFor(e.clientX, e.clientY, p.source) });
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      press.current = null;
      if (p.dragging) {
        const target = targetFor(e.clientX, e.clientY, p.source);
        setDrag(undefined);
        if (target && p.source) live.current.apply(p.source, target);
        return;
      }
      if (!ignoreTap.current) live.current.tap(p.source, e.clientX, e.clientY);
    };
    const cancel = () => { press.current = null; setDrag(undefined); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const begin = (source: Source | undefined, e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // A touch that may be a drag must not scroll the page.
    lockScrollWhilePointerDown(e.pointerId);
    press.current = { source, x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false };
  };
  /** A press on the map: on a section it may start a drag; if it's only a tap, what's picked up is put down. */
  const mapPress = (e: React.PointerEvent) => {
    const at = placeAtPoint(e.clientX, e.clientY);
    const index = at ? sectionIndexAt(at.place, at.t) : undefined;
    const source: Source | undefined = at && index !== undefined ? { kind: 'section', placeId: at.place.id, index } : undefined;
    begin(source, e);
  };

  // What the map shows while carrying or choosing.
  const carrying = drag?.source ?? picked;
  const holders = useMemo(() => {
    const kinds = carrying?.kind === 'chip' ? carrying.choice.categories : carrying?.kind === 'item' && carrying.item.kind ? [carrying.item.kind] : undefined;
    if (!kinds) return [] as { place: Place; rect: { x: number; y: number; w: number; h: number } }[];
    const out: { place: Place; rect: { x: number; y: number; w: number; h: number } }[] = [];
    for (const place of layout.places) {
      for (const s of sectionShapes(place)) if (stocks(kinds, s.categoryId, parent)) out.push({ place, rect: s.rect });
    }
    return out;
  }, [carrying, layout, parent]);

  const over = drag?.over?.kind === 'place' ? drag.over : undefined;
  const overPlace = over && layout.places.find((p) => p.id === over.placeId);
  const hint = drag
    ? drag.over?.kind === 'tray'
      ? (drag.source.kind === 'section' ? `Let go to take ${labelOf(drag.source)} off.` : 'Drop it on a shelf.')
      : overPlace && over && drag.source.kind === 'item'
        ? `Let go to save ${labelOf(drag.source)} here${overPlace.label ? ` · ${overPlace.label}` : ''}.`
      : overPlace && over
        ? `${describeDrop(overPlace, over.drop, nameOf, labelOf(drag.source))}${overPlace.label ? ` · ${overPlace.label}` : ''}`
        : 'Drop it on a shelf or area.'
    : picked?.kind === 'chip' || picked?.kind === 'item'
      ? `Tap a shelf to put ${labelOf(picked)} there, once. Tap its chip again to put it down.`
      : picked?.kind === 'section'
        ? `Tap where ${labelOf(picked)} should go: on a section to swap, between sections to move it.`
        : 'Drag a category onto a shelf, or tap one and then tap the shelf. Drag a section off a shelf to take it off. Tap a shelf to see what is on it. Pinch or use + to zoom.';

  const selPlace = sel && layout.places.find((p) => p.id === sel.placeId);
  const selCat = selPlace && sel.index >= 0 ? selPlace.categories[sel.index] : undefined;
  const itemsHere = selPlace && selCat
    ? products.filter((p) => p.categoryId && p.locations?.[layout.id] && placeIdOf(p.locations[layout.id]!) === selPlace.id && stocks([selCat], p.categoryId, parent)).length
    : 0;
  const nudge = (d: number) => {
    if (!selPlace || sel === undefined) return;
    live.current.apply({ kind: 'section', placeId: selPlace.id, index: sel.index }, { kind: 'place', placeId: selPlace.id, drop: { kind: 'replace', index: sel.index + d }, at: { x: 0, y: 0 }, t: 0 });
  };

  const chip = (c: ChipChoice) => {
    const here = placesStocking(layout, c).length;
    const on = picked?.kind === 'chip' && picked.choice.key === c.key;
    return (
      <button key={c.key} type="button" data-chip={c.key}
        className={`cat-chip-btn stock-chip${on ? ' active' : ''}${here === 0 ? ' unplaced' : ''}${drag?.source.kind === 'chip' && drag.source.choice.key === c.key ? ' dragging' : ''}`}
        style={c.color ? ({ '--cat': c.color } as React.CSSProperties) : undefined}
        aria-pressed={on}
        aria-label={`${c.label}${here === 0 ? ', not on the map yet' : `, on ${here} part${here === 1 ? '' : 's'} of the map`}`}
        onPointerDown={(e) => begin({ kind: 'chip', choice: c }, e)}>
        <span aria-hidden="true">{c.icon}</span> {c.label}{start?.counts.get(c.key) ? <span className="muted small"> · {start.counts.get(c.key)}</span> : null}
      </button>
    );
  };

  const itemChip = (it: StockItem) => {
    const on = picked?.kind === 'item' && picked.item.productId === it.productId;
    const color = it.kind ? looks.get(topOf(it.kind))?.color : undefined;
    return (
      <button key={it.productId} type="button" data-chip={`item:${it.productId}`}
        className={`cat-chip-btn stock-chip${on ? ' active' : ''}${it.placed ? '' : ' unplaced'}${drag?.source.kind === 'item' && drag.source.item.productId === it.productId ? ' dragging' : ''}`}
        style={color ? ({ '--cat': color } as React.CSSProperties) : undefined}
        aria-pressed={on}
        aria-label={`${it.name}${it.placed ? ', has a place' : ', no place yet'}`}
        onPointerDown={(e) => begin({ kind: 'item', item: it }, e)}>
        <span aria-hidden="true">{it.kind ? iconOf(topOf(it.kind)) : ''}</span> {it.name}
      </button>
    );
  };
  /** The part of the screen the tour is talking about. */
  const focus = tourStep === undefined ? undefined : STOCK_TOUR[tourStep]?.focus;
  const showItems = tab === 'items' && !!items?.length;

  return (
    <section className="card stock-editor" aria-label="Stock the shelves">
      <div className="fix-head">
        <h3>Stock the shelves</h3>
        {tourStep === undefined && <button type="button" className="link" onClick={() => setTourStep(0)}>Tour</button>}
        <button type="button" className="btn primary" onClick={onDone}>Done</button>
      </div>
      {tourStep !== undefined && (
        <StockTour step={tourStep} onStep={setTourStep} onClose={() => setTourStep(undefined)} onEditMap={onEditMap} />
      )}
      <div className={`map-wrap shop-map store-preview stock-map${focus === 'map' ? ' tour-focus' : ''}`} {...zoom.handlers}>
        <StoreMap
          ref={svgRef}
          layout={layout}
          view={zoom.rect}
          look={{ colorOf: (id) => looks.get(id)?.color, iconOf }}
          svgProps={{ onPointerDown: mapPress, style: { touchAction: 'none' } }}
        >
          <g className="stock-overlay" pointerEvents="none">
            {holders.map((h, i) => (
              <rect key={`h${i}`} className="stock-holder" x={h.rect.x - 0.05} y={h.rect.y - 0.05} width={h.rect.w + 0.1} height={h.rect.h + 0.1} rx={0.3} />
            ))}
            {selPlace && sel && sel.index >= 0 && sectionShapes(selPlace)[sel.index] && (() => {
              const r = sectionShapes(selPlace)[sel.index].rect;
              return <rect className="stock-sel" x={r.x - 0.1} y={r.y - 0.1} width={r.w + 0.2} height={r.h + 0.2} rx={0.35} />;
            })()}
            {overPlace && over && drag?.source.kind !== 'item' && <DropMark place={overPlace} drop={over.drop} />}
          </g>
        </StoreMap>
        <ZoomButtons scale={zoom.scale} onIn={() => zoom.zoomIn()} onOut={zoom.zoomOut} onFit={zoom.fit} />
      </div>
      <p className="stock-hint" role="status" aria-live="polite">{hint}</p>
      {selPlace && (
        <div className="stock-card" role="group" aria-label="Selected section">
          {selPlace.categories.length > 0 && (
            <span className="stock-on" role="group" aria-label={`On ${selPlace.label || 'this shelf'}`}>
              {selPlace.categories.map((c, i) => (
                <span key={c} className={`cat-chip stock-on-chip${i === sel!.index ? ' current' : ''}`} style={{ '--cat': looks.get(c)?.color ?? '#999' } as React.CSSProperties}>
                  <button type="button" className="stock-on-name" onClick={() => setSel({ placeId: selPlace.id, index: i })}>
                    <span aria-hidden="true">{iconOf(c)}</span> {nameOf(c)}
                  </button>
                  <button type="button" className="stock-on-x" aria-label={`Take ${nameOf(c)} off ${selPlace.label || 'this shelf'}`}
                    onClick={() => live.current.apply({ kind: 'section', placeId: selPlace.id, index: i }, { kind: 'tray' })}>×</button>
                </span>
              ))}
            </span>
          )}
          {selCat ? (
            <>
              <span className="cat-chip" style={{ '--cat': looks.get(selCat)?.color ?? '#999' } as React.CSSProperties}>
                <span aria-hidden="true">{iconOf(selCat)}</span> {nameOf(selCat)}
              </span>
              <span className="muted small">
                {selPlace.label || 'this shelf'}{itemsHere ? ` · ${itemsHere} item${itemsHere === 1 ? '' : 's'} saved here` : ''}
              </span>
              <span className="stock-card-actions">
                <button type="button" className="icon" disabled={sel!.index === 0} aria-label={`Move ${nameOf(selCat)} earlier`} onClick={() => nudge(-1)}>
                  <Icon name="arrow-left" />
                </button>
                <button type="button" className="icon" disabled={sel!.index >= selPlace.categories.length - 1} aria-label={`Move ${nameOf(selCat)} later`} onClick={() => nudge(1)}>
                  <Icon name="arrow-right" />
                </button>
                <button type="button" className="btn" onClick={() => { setPicked({ kind: 'section', placeId: selPlace.id, index: sel!.index }); setSel(undefined); }}>Move…</button>
                <button type="button" className="btn danger" onClick={() => live.current.apply({ kind: 'section', placeId: selPlace.id, index: sel!.index }, { kind: 'tray' })}>Take off</button>
              </span>
            </>
          ) : (
            <span className="muted small">{selPlace.label || 'This part'} has nothing on it yet. Pick a category below, then tap it.</span>
          )}
        </div>
      )}
      <div className={`stock-tray${focus === 'tray' ? ' tour-focus' : ''}${drag?.source.kind === 'section' && drag.over?.kind === 'tray' ? ' drop-off' : ''}`} data-stock-tray="" role="group" aria-label="Categories">
        {!!items?.length && (
          <div className="chips stock-tabs" role="group" aria-label="What to place">
            <button type="button" className={`chip${!showItems ? ' active' : ''}`} aria-pressed={!showItems} onClick={() => setTab('kinds')}>Kinds</button>
            <button type="button" className={`chip${showItems ? ' active' : ''}`} aria-pressed={showItems} onClick={() => setTab('items')}>Your list · {items.length}</button>
          </div>
        )}
        <div className="chips wrap">
          {showItems ? items!.map(itemChip) : choices.map(chip)}
          {!showItems && <button type="button" className="cat-chip-btn more" aria-expanded={more} onClick={() => setMore((m) => !m)}>More…</button>}
        </div>
        {more && !showItems && (
          <CategoryPicker
            categories={categories}
            onPick={(id) => {
              const cat = categories.find((c) => c.id === id);
              if (cat) { setPicked({ kind: 'chip', choice: choiceForCategory(cat, looks) }); setMore(false); }
            }}
            iconOf={iconOf}
            label="Find another category"
            placeholder="Find another category…"
            clearOnPick
            autoFocus
          />
        )}
        <p className="muted small stock-legend">
          {start ? (start.counts.size ? 'These are the kinds of things on your lists, with how many of each. ' : 'These are the most common kinds. ') : ''}
          {showItems ? 'Dashed items have no place here yet. Drop one on the exact spot where it is.' : 'Dashed chips aren’t on the map yet. Pick one up to see where it is now.'}
        </p>
      </div>
      {drag && (
        <div className="dept-ghost chip stock-ghost" style={{ left: drag.x, top: drag.y, ...(colorFor(drag.source) && { '--cat': colorFor(drag.source) } as React.CSSProperties) }} aria-hidden="true">
          {iconFor(drag.source)} {labelOf(drag.source)}
        </div>
      )}
    </section>
  );
}

/** Where a drop would land: the section it takes over, or a bar between sections. */
function DropMark({ place, drop }: { place: Place; drop: Drop }) {
  const f = footprint(place);
  const alongX = runsAlongX(place);
  const spans = spansOf(place);
  if (drop.kind === 'replace') {
    const r = sectionShapes(place)[drop.index]?.rect;
    return r ? <rect className="stock-target replace" x={r.x - 0.1} y={r.y - 0.1} width={r.w + 0.2} height={r.h + 0.2} rx={0.35} /> : null;
  }
  if (!spans.length) return <rect className="stock-target replace" x={f.x - 0.1} y={f.y - 0.1} width={f.w + 0.2} height={f.h + 0.2} rx={0.35} />;
  const t = drop.index <= 0 ? 0 : drop.index >= spans.length ? 1 : spans[drop.index].from;
  const bar = 0.4;
  return alongX
    ? <rect className="stock-target insert" x={f.x + f.w * t - bar / 2} y={f.y - 0.5} width={bar} height={f.h + 1} rx={0.2} />
    : <rect className="stock-target insert" x={f.x - 0.5} y={f.y + f.h * t - bar / 2} width={f.w + 1} height={bar} rx={0.2} />;
}
