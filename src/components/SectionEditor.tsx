import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { exactKey, parseExactKey, runsAlongX } from '../core/geometry';
import { placeIdOf } from '../core/holdings';
import { tempFor } from '../core/chips';
import {
  autoOf, fits, groupMiddle, groupStack, otherSide, planDrop, sectionAt, sectionOrder, stackOf,
  type Group, type Plan, type Source, type Target,
} from '../core/sections';
import { patchFor } from '../core/stock';
import { stocks, type ParentFn } from '../core/taxonomy';
import { DoneButton } from './DoneButton';
import type { Category, ListItem, Place, Product, StoreLayout } from '../core/types';
import type { SectionLook } from '../display';
import { CategoryPicker } from './CategoryPicker';
import { ExtendCard } from './ExtendCard';
import type { Extension } from '../core/extend';
import { Icon } from './Icon';
import { StoreMap } from './StoreMap';
import { SheetClose, useAutoDismiss, useDismiss } from './Dismiss';
import { normalize } from '../core/catalog';

/** An item on the shopping list, as the editor needs it. */
export interface EditorItem {
  item: ListItem;
  product?: Product;
  categoryId?: string;
}

/** What the editor asks the app to change, in one step (so one Undo covers it). */
export interface SectionChange {
  /** Changes to the place being edited. */
  patch?: Partial<Place>;
  /** Items to take the saved spot off of. */
  forget?: string[];
  /** An item saved at a spot on the place. */
  save?: { item: ListItem; key: string };
  /** The aisle's name, or taking its name off (the shelves stay). */
  aisle?: { id: string; label?: string; remove?: boolean };
}

type Tab = 'cats' | 'tools' | 'list' | 'map';
type Drag = { src: Source; x: number; y: number; over?: Target };

/**
 * One shelf, area or aisle side, enlarged and laid out left to right: its sections as coloured bands with the
 * subcategories listed under them. Categories and list items are dragged on from the drawers below (or tapped, then
 * tapped on the strip). Dropped between sections they make a new one; on a section they are added to it. Items never
 * go in the cart from here, and an item can go on any section: one that doesn't belong shows as a chip of its own.
 */
interface Props {
  /** The store as the app reads it. */
  layout: StoreLayout;
  placeId: string;
  products: readonly Product[];
  categories: readonly Category[];
  looks: ReadonlyMap<string, { color: string; icon: string }>;
  look?: SectionLook;
  parent: ParentFn;
  /** What's still to buy on the active list. */
  listItems: readonly EditorItem[];
  onPlace: (id: string) => void;
  /** Makes a change and returns what Undo restores. */
  onChange: (change: SectionChange) => unknown;
  /** Takes a saved spot off an item. */
  onForgetItem: (productId: string) => unknown;
  onUndo: (snapshot: unknown) => void;
  onDone: () => void;
  /** This shelf seems to run further than the map shows. */
  due?: Extension;
  onExtend?: (d: Extension) => void;
  onKeep?: (d: Extension) => void;
  /**
   * An item already checked off, ready to drop on a section. The strip starts
   * with it picked, and it stays picked when you move to another shelf.
   */
  placing?: EditorItem;
  /** That item was saved on a section. The editor closes. */
  onPlaced?: (note: string, snapshot: unknown) => void;
}

export function SectionEditor(props: Props) {
  const place = props.layout.places.find((p) => p.id === props.placeId);
  if (!place) {
    return (
      <section className="card sec-ed" aria-label="Sections">
        <p className="muted">That part is gone.</p>
        <DoneButton onClick={props.onDone} />
      </section>
    );
  }
  return <Editor {...props} place={place} />;
}

function Editor({ layout, place, products, categories, looks, look, parent, listItems, onPlace, onChange, onForgetItem, onUndo, onDone, due, onExtend, onKeep, placing, onPlaced }: Props & { place: Place }) {
  const order = useMemo(() => sectionOrder(layout), [layout]);
  const [tab, setTab] = useState<Tab | null>('map');
  const [savedOpen, setSavedOpen] = useState<number | 'all' | null>(null);
  const [picked, setPicked] = useState<Source | undefined>(placing ? { kind: 'item', itemId: placing.item.id } : undefined);
  const [drag, setDrag] = useState<Drag>();
  const [sel, setSel] = useState<number>();
  /** The item is saved on this section. Tapping it confirms; Cancel undoes the save. */
  const [confirmOn, setConfirmOn] = useState<{ index: number; snapshot: unknown; note: string }>();
  const confirmRef = useRef(confirmOn);
  confirmRef.current = confirmOn;
  const finished = useRef(false);
  const [more, setMore] = useState<string>();
  const [toast, setToast] = useState<{ text: string; snapshot?: unknown }>();
  const [hint, setHint] = useState<{ text: string; ok: boolean }>();
  const [query, setQuery] = useState('');
  /** A list item pressed and held, ready to drag (touch only: a plain swipe over the list scrolls it). */
  const [heldId, setHeld] = useState<string>();
  /** A category just found by search: its row is opened and scrolled to. */
  const [found, setFound] = useState<{ id: string; n: number }>();
  const bodyRef = useRef<HTMLDivElement>(null);

  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Deleted category';
  const colorOf = (id: string) => looks.get(parent(id) ?? id)?.color ?? looks.get(id)?.color;
  const iconOf = (id: string) => looks.get(id)?.icon ?? looks.get(parent(id) ?? id)?.icon;

  const stack = place.own ?? place.categories;
  const groups = useMemo(() => groupStack(stack, parent, place.auto), [stack, parent, place.auto]);
  const side = otherSide(layout, place.id);
  // What the shelf holds from items put there, beyond what was set by hand.
  const held = Object.entries(place.holds ?? {}).filter(([id]) => !stack.includes(id));

  // Where each product saved on this place sits, and whether this place stocks its kind.
  const onShelf = useMemo(() => {
    return products.flatMap((p) => {
      const key = p.locations?.[layout.id];
      if (!key || placeIdOf(key) !== place.id) return [];
      const exact = parseExactKey(key);
      const along = exact ? (place.kind === 'shelf' || runsAlongX(place) ? exact.spot.u : exact.spot.v) : undefined;
      const section = along === undefined ? undefined : sectionAt(groups, along);
      // Out of place: its kind isn't what the section is named for (or, with no spot, the place doesn't stock it).
      const odd = !!p.categoryId && (section === undefined ? !stocks(stack, p.categoryId, parent) : !fits(groups[section], p.categoryId, parent));
      return [{ product: p, section, odd }];
    });
  }, [products, layout.id, place, groups, stack, parent]);

  const placingRef = useRef(placing);
  placingRef.current = placing;
  const live = useRef({ groups, picked, plan: (_s: Source, _t: Target | undefined): Plan | undefined => undefined, apply: (_s: Source, _t: Target) => {} });
  live.current.groups = groups;
  live.current.picked = picked;
  const press = useRef<{ src: Source | undefined; x: number; y: number; id: number; dragging: boolean; band?: number; armed: boolean; timer?: number } | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  // The drop zone sits at the end of the strip. Bring it into view so a crowded shelf still shows where to tap.
  useEffect(() => {
    if (!placing || confirmOn) return;
    const wrap = stripRef.current;
    const drop = wrap?.querySelector<HTMLElement>('.sec-ed-drop');
    if (!wrap || !drop) return;
    wrap.scrollLeft = Math.max(0, drop.offsetLeft + drop.offsetWidth - wrap.clientWidth + 8);
  }, [placing, confirmOn, place.id, groups.length]);
  const scrollTimer = useRef<number>();
  const last = useRef<{ x: number; y: number }>();

  const itemOf = (src: Source) => {
    if (src.kind !== 'item') return undefined;
    return listItems.find((i) => i.item.id === src.itemId) ?? (placing?.item.id === src.itemId ? placing : undefined);
  };
  const labelOf = (src: Source): string => {
    if (src.kind === 'item') return itemOf(src)?.item.name ?? 'Item';
    if (src.kind === 'section') return groups[src.index] ? nameOf(groups[src.index].top) : '';
    if (src.kind === 'sub') return nameOf(src.id);
    return src.ids.map(nameOf).join(' + ');
  };
  const colorFor = (src: Source): string | undefined => {
    if (src.kind === 'item') { const c = itemOf(src)?.categoryId; return c ? colorOf(c) : undefined; }
    if (src.kind === 'section') return groups[src.index] ? colorOf(groups[src.index].top) : undefined;
    return colorOf(src.kind === 'sub' ? src.id : src.ids[0]);
  };

  live.current.plan = (src, t) => {
    if (!t) return undefined;
    const it = itemOf(src);
    const source: Source = src.kind === 'item' ? { kind: 'item', itemId: src.itemId, categoryId: it?.categoryId } : src;
    return planDrop(live.current.groups, source, t, parent, nameOf, it?.item.name);
  };

  /** Where along this place a section's middle is, as a saved spot. */
  const spotKey = (gs: readonly Group[], index: number) => {
    const t = groupMiddle(gs, index);
    return exactKey(place.id, place.kind === 'area' && !runsAlongX(place) ? { u: 0.5, v: t } : { u: t, v: 0.5 });
  };

  /** The change that makes `gs` the sections: the stack, and which of them are only there while items are. */
  const stackPatch = (gs: readonly Group[], temp?: Place['temp']): Partial<Place> => {
    const auto = autoOf(gs);
    return { ...(patchFor(place, stackOf(gs), temp) as Partial<Place>), auto: auto.length ? auto : undefined };
  };

  /** Pins a section that is only there while items are (it stays when empty), or lets a pinned one go when it is. */
  const togglePin = (i: number) => {
    const g = groups[i];
    if (!g) return;
    const gs = groups.map((x, k) => (k === i ? { ...x, auto: !x.auto } : x));
    say(g.auto ? `${nameOf(g.top)} is pinned to this ${place.kind === 'shelf' ? 'shelf' : 'area'}.` : `${nameOf(g.top)} will go when nothing is saved on it.`, onChange({ patch: stackPatch(gs) }));
  };

  const removeSection = (i: number) => {
    const g = groups[i];
    if (!g) return;
    const left = groups.filter((_, k) => k !== i);
    const kept = onShelf.filter((o) => o.section === i).length;
    // Whatever was saved on it stays on the shelf: it goes to the section for its kind or the one beside it (see core/shelf.ts).
    say(kept ? `${nameOf(g.top)} removed. Its ${kept} saved item${kept === 1 ? ' stays' : 's stay'} on this ${place.kind === 'shelf' ? 'shelf' : 'area'}.` : `${nameOf(g.top)} removed from this ${place.kind === 'shelf' ? 'shelf' : 'area'}.`,
      onChange({ patch: stackPatch(left) }));
    setSel(undefined);
  };

  const say = (text: string, snapshot?: unknown) => setToast({ text, snapshot });
  useAutoDismiss(!!toast, () => setToast(undefined), 6000);
  useDismiss(toast ? () => setToast(undefined) : undefined);
  const undoConfirm = () => {
    const c = confirmRef.current;
    if (!c) return false;
    confirmRef.current = undefined;
    setConfirmOn(undefined);
    setSel(undefined);
    onUndo(c.snapshot);
    return true;
  };
  /** Leave the editor. An unconfirmed placement is undone, so the item is not saved. */
  const leavePlacing = () => { undoConfirm(); onDone(); };
  const finishPlace = (note: string, snapshot: unknown) => {
    if (finished.current) return;
    finished.current = true;
    onPlaced?.(note, snapshot);
  };
  // Escape: while placing, leave (an unconfirmed placement is undone). Otherwise put down what's picked, then the selected section, then leave.
  useDismiss(() => { if (placing) leavePlacing(); else if (picked) setPicked(undefined); else if (sel !== undefined) setSel(undefined); else onDone(); });

  /** Does what a drop (or a tap on the strip) plans. */
  const apply = (src: Source, target: Target) => {
    const p = live.current.plan(src, target);
    if (!p) return;
    if (!p.ok) { if (p.text) say(p.text); return; }
    const next = stackOf(p.groups);
    const changed = next.join('|') !== stack.join('|') || autoOf(p.groups).join('|') !== autoOf(groups).join('|');
    const patch: Partial<Place> = {};
    const forget: string[] = [];
    if (changed) Object.assign(patch, stackPatch(p.groups, src.kind === 'cat' ? tempFor(src.ids) : src.kind === 'sub' ? tempFor([src.id]) : undefined));
    let save: SectionChange['save'];
    let note = p.text.replace(/^(New section|Move|Add|Save)/, (m) => ({ 'New section': 'Section added:', Move: 'Moved:', Add: 'Added:', Save: 'Saved:' }[m] ?? m));
    if (src.kind === 'item') {
      const it = itemOf(src);
      if (it && p.saveOn !== undefined) {
        save = { item: it.item, key: spotKey(p.groups, p.saveOn) };
        // An item shelved on a section of another kind shows as a chip there, so the shelf doesn't also learn a section of its kind.
        if (it.categoryId && !stocks(next, it.categoryId, parent) && !(patch.hides ?? place.hides ?? []).includes(it.categoryId)) {
          patch.hides = [...(patch.hides ?? place.hides ?? []), it.categoryId];
        }
        const sectionName = nameOf(p.groups[p.saveOn].top);
        const placed = placing && it.item.id === placing.item.id;
        note = placed
          ? `${it.item.name} saved on ${sectionName}.`
          : `${it.item.name} saved on ${sectionName}. Still on your list.`;
      }
    }
    const snapshot = onChange({ ...(Object.keys(patch).length && { patch }), ...(forget.length && { forget }), ...(save && { save }) });
    const placed = placing && save && save.item.id === placing.item.id;
    // Saved, but still open: tapping that section confirms. Cancel undoes it.
    if (placed && p.saveOn !== undefined) {
      const next = { index: p.saveOn, snapshot, note };
      confirmRef.current = next;
      setConfirmOn(next);
      setSel(p.saveOn);
      return;
    }
    say(note, snapshot);
    setPicked(undefined);
    setSel(src.kind === 'section' ? undefined : sel);
  };

  live.current.apply = apply;

  // ----- pointer: drag, or tap -----
  const targetAt = (x: number, y: number): Target | undefined => {
    const el = document.elementFromPoint(x, y);
    if (!el) return undefined;
    const gap = el.closest('[data-gap]') as HTMLElement | null;
    if (gap) return { type: 'gap', index: Number(gap.dataset.gap) };
    const sec = el.closest('[data-sec]') as HTMLElement | null;
    if (sec) {
      const r = sec.getBoundingClientRect();
      const f = (x - r.left) / r.width;
      return { type: 'sec', index: Number(sec.dataset.sec), zone: f < 0.5 ? 'left' : 'right', edge: f < 0.22 || f > 0.78 };
    }
    if (el.closest('[data-strip]') && !live.current.groups.length) return { type: 'gap', index: 0 };
    return undefined;
  };
  const sourceOf = (el: HTMLElement): Source | undefined => {
    const [kind, ...rest] = (el.dataset.src ?? '').split(':');
    const v = rest.join(':');
    if (kind === 'cat') return { kind: 'cat', ids: v.split(',') };
    if (kind === 'sub') return { kind: 'sub', id: v };
    if (kind === 'item') return { kind: 'item', itemId: v };
    if (kind === 'section') return { kind: 'section', index: Number(v) };
    return undefined;
  };
  const same = (a?: Source, b?: Source) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

  const showTarget = (src: Source, t: Target | undefined) => {
    const p = live.current.plan(src, t);
    setHint(p ? { text: p.text || 'Drop it on the strip.', ok: p.ok } : { text: 'Drop it on the strip.', ok: false });
    setDrag((d) => (d ? { ...d, over: t } : d));
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) return;
      if (!p.src) return;
      // A list item that isn't ready to drag: this is a scroll, so leave it to the list.
      if (!p.dragging && !p.armed) { window.clearTimeout(p.timer); press.current = null; setHeld(undefined); return; }
      p.dragging = true;
      last.current = { x: e.clientX, y: e.clientY };
      setDrag((d) => ({ src: p.src!, x: e.clientX, y: e.clientY, over: d?.over }));
      showTarget(p.src, targetAt(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      window.clearTimeout(p.timer);
      press.current = null;
      setHeld(undefined);
      if (p.dragging) {
        const t = targetAt(e.clientX, e.clientY);
        setDrag(undefined);
        setHint(undefined);
        if (t && p.src) live.current.apply(p.src, t);
        return;
      }
      // A tap: pick it up, or (a section) select it, or put down what's picked.
      const src = p.src;
      if (!src) return;
      if (src.kind === 'section') {
        if (placingRef.current) return;
        if (live.current.picked) live.current.apply(live.current.picked, { type: 'sec', index: src.index, zone: 'right', edge: false });
        else setSel((s) => (s === src.index ? undefined : src.index));
        return;
      }
      setPicked((cur) => (same(cur, src) ? undefined : src));
    };
    const cancel = () => { window.clearTimeout(press.current?.timer); press.current = null; setHeld(undefined); setDrag(undefined); setHint(undefined); };
    // Once a held item is lifted the touch must not also scroll the list.
    const stopScroll = (e: TouchEvent) => { if (press.current?.armed && e.cancelable) e.preventDefault(); };
    window.addEventListener('touchmove', stopScroll, { passive: false });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', stopScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Holding a dragged chip near an end of the strip scrolls it, so every section can be reached.
  useEffect(() => {
    if (!drag) return;
    scrollTimer.current = window.setInterval(() => {
      const strip = stripRef.current;
      const at = last.current;
      if (!strip || !at) return;
      const r = strip.getBoundingClientRect();
      const edge = 56;
      let v = 0;
      if (at.y > r.top - 30 && at.y < r.bottom + 30) {
        if (at.x < r.left + edge) v = -Math.ceil((r.left + edge - at.x) / 5);
        else if (at.x > r.right - edge) v = Math.ceil((at.x - (r.right - edge)) / 5);
      }
      if (v) { strip.scrollLeft += v; if (press.current?.src) showTarget(press.current.src, targetAt(at.x, at.y)); }
    }, 16);
    return () => window.clearInterval(scrollTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag]);

  const begin = (src: Source, e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Chips and sections lift at once. A list item must be ticked or held first (a mouse needn't: it has a wheel).
    const gated = src.kind === 'item' && e.pointerType !== 'mouse';
    const ready = !gated || same(live.current.picked, src);
    const entry: NonNullable<typeof press.current> = { src, x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false, armed: ready };
    if (!ready) {
      entry.timer = window.setTimeout(() => {
        if (press.current !== entry) return;
        entry.armed = true;
        setHeld(src.kind === 'item' ? src.itemId : undefined);
        try { navigator.vibrate?.(12); } catch { /* not everywhere */ }
      }, 380);
    }
    press.current = entry;
  };
  const press$ = (e: React.PointerEvent) => {
    const el = (e.target as HTMLElement).closest('[data-src]') as HTMLElement | null;
    const src = el && sourceOf(el);
    if (src && !(placing && src.kind === 'section')) begin(src, e);
  };

  // Tap what's picked, then the strip (a gap, or a section).
  const tapStrip = (e: React.MouseEvent) => {
    const band = (e.target as HTMLElement).closest('[data-src^="section:"]') as HTMLElement | null;
    const waiting = confirmRef.current;
    if (placing && waiting && band) {
      const index = Number(band.dataset.src!.slice('section:'.length));
      if (index === waiting.index) finishPlace(waiting.note, waiting.snapshot);
      return;
    }
    if (!picked) return;
    // While placing, one tap saves the item there. Tapping that section afterwards confirms.
    if (placing && picked.kind === 'item') {
      if (waiting) return;
      const gapEl = (e.target as HTMLElement).closest('[data-gap]') as HTMLElement | null;
      const secEl = (e.target as HTMLElement).closest('[data-sec]') as HTMLElement | null;
      const target: Target | undefined = band
        ? { type: 'sec', index: Number(band.dataset.src!.slice('section:'.length)), zone: 'left', edge: false }
        : gapEl ? { type: 'gap', index: Number(gapEl.dataset.gap) }
          : secEl ? { type: 'sec', index: Number(secEl.dataset.sec), zone: 'left', edge: false }
            : !live.current.groups.length ? { type: 'gap', index: 0 } : undefined;
      if (target) apply(picked, target);
      return;
    }
    if (band) return;
    const gap = (e.target as HTMLElement).closest('[data-gap]') as HTMLElement | null;
    const sec = (e.target as HTMLElement).closest('[data-sec]') as HTMLElement | null;
    if (gap) apply(picked, { type: 'gap', index: Number(gap.dataset.gap) });
    else if (sec) {
      const r = sec.getBoundingClientRect();
      apply(picked, { type: 'sec', index: Number(sec.dataset.sec), zone: (e.clientX - r.left) / r.width < 0.5 ? 'left' : 'right', edge: false });
    } else if (!groups.length) apply(picked, { type: 'gap', index: 0 });
  };

  // ----- navigation -----
  const at = order.indexOf(place.id);
  const go = (d: number) => {
    const id = order[at + d];
    if (!id) return;
    setSel(undefined);
    if (!placing) setPicked(undefined);
    onPlace(id);
  };
  const title = side ? `${side.aisle} – ${side.side === 'left' ? 'Left' : 'Right'} side` : place.label || (place.kind === 'shelf' ? 'Shelf' : 'Area');

  // ----- the strip -----
  const overPlan = drag ? live.current.plan(drag.src, drag.over) : undefined;
  const overSection = overPlan?.ok ? overPlan.section : undefined;
  const overGap = overPlan?.ok ? overPlan.gap : undefined;
  const odd = new Map<number, Product[]>();
  const counts = new Map<number, number>();
  for (const o of onShelf) {
    if (o.section === undefined) continue;
    if (o.odd) odd.set(o.section, [...(odd.get(o.section) ?? []), o.product]);
    else counts.set(o.section, (counts.get(o.section) ?? 0) + 1);
  }
  const dropZone = (i: number) => (
    <button key={`drop${i}`} type="button" className="sec-ed-drop" data-gap={i}>
      Tap here to place {placing?.item.name}
    </button>
  );
  const gap = (i: number) => (
    placing && !confirmOn && i === groups.length && groups.length > 0
      ? dropZone(i)
      : <div key={`g${i}`} className={`sec-ed-gap${overGap === i ? ' over' : ''}`} data-gap={i} aria-hidden="true" />
  );
  const secStyle = (id: string) => ({ '--c': colorOf(id) ?? 'var(--muted)' }) as React.CSSProperties;

  const strip = (
    <div className={`sec-ed-strip-wrap${drag ? ' dragging' : ''}`} ref={stripRef} data-strip="" onPointerDown={press$} onClick={tapStrip}>
      <div className="sec-ed-strip">
        {!(placing && !groups.length && !confirmOn) && gap(0)}
        {placing && !groups.length && !confirmOn && dropZone(0)}
        {!placing && !groups.length && !onShelf.length && <div className="sec-ed-empty">Nothing here yet. Drag a category here, or tap one below and then tap here.</div>}
        {!placing && !groups.length && onShelf.length > 0 && (
          <div className="sec-ed-secwrap">
            <div className="sec-ed-sec" data-sec-none="">
              <div className="sec-ed-band none" style={secStyle('')} role="group" aria-label="No category section">No category</div>
              <button type="button" className="sec-ed-badge" aria-label={`${onShelf.length} saved with no category`} aria-expanded={savedOpen === 'all'}
                onClick={() => setSavedOpen((cur) => (cur === 'all' ? null : 'all'))}>{onShelf.length} saved</button>
              <div className="sec-ed-chips"><span className="sec-ed-all">Saved items with no category. Drag a category here to sort them.</span></div>
            </div>
          </div>
        )}
        {groups.map((g, i) => {
          const strays = odd.get(i) ?? [];
          const n = counts.get(i) ?? 0;
          const lifted = drag?.src.kind === 'section' && drag.src.index === i;
          return (
            <div key={`${g.top}:${i}`} className="sec-ed-secwrap">
              <div className={`sec-ed-sec${g.auto ? ' auto' : ' pinned'}${sel === i ? ' selected' : ''}${confirmOn?.index === i ? ' confirm' : ''}${overSection === i ? ' drop-on' : ''}${lifted ? ' lifted' : ''}`} data-sec={i}>
                <div className="sec-ed-bandwrap">
                  <button type="button" className="sec-ed-band" data-src={`section:${i}`} style={secStyle(g.top)} aria-label={`${nameOf(g.top)} section`}>
                    <span aria-hidden="true">{iconOf(g.top)} </span>{nameOf(g.top)}
                  </button>
                  {!placing && <button type="button" className={`sec-ed-kept${g.auto ? ' auto' : ''}`} aria-pressed={!g.auto}
                    title={g.auto ? `Here because items are saved on it. It goes when the last one does. Tap to pin it here.` : `Pinned to this shelf by you. It stays even with nothing saved on it. Tap to let it go when empty.`}
                    onClick={(e) => { e.stopPropagation(); togglePin(i); }}>
                    <Icon name={g.auto ? 'square-dashed' : 'map-pinned'} />
                    {g.auto ? 'While stocked' : 'Pinned'}
                  </button>}
                  {!placing && (n + strays.length) > 0 && (
                    <button type="button" className="sec-ed-badge" aria-label={`${n + strays.length} saved in ${nameOf(g.top)}`} aria-expanded={savedOpen === i}
                      onClick={() => setSavedOpen((cur) => (cur === i ? null : i))}>{n + strays.length} saved</button>
                  )}
                  {!placing && <button type="button" className="sec-ed-remove" aria-label={`Remove ${nameOf(g.top)} from the shelf`} title="Remove from the shelf"
                    onClick={(e) => { e.stopPropagation(); removeSection(i); }}><Icon name="x" /></button>}
                </div>
                {strays.length > 0 && (
                  <div className="sec-ed-chips">
                    {strays.map((p) => (
                      <span key={p.id} className="sec-ed-chip stray" style={secStyle(p.categoryId ?? '')} title={`${p.name} is ${p.categoryId ? nameOf(p.categoryId) : 'unsorted'}, shelved here`}>
                        <i className="tag">{p.categoryId ? nameOf(parent(p.categoryId) ?? p.categoryId) : '?'}</i>
                        {p.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {gap(i + 1)}
            </div>
          );
        })}
      </div>
    </div>
  );

  // ----- the drawers -----
  const tops = categories.filter((c) => !c.parent).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const subsOf = (id: string) => categories.filter((c) => c.parent === id);
  const catChip = (id: string, sub: boolean) => {
    const src: Source = sub ? { kind: 'sub', id } : { kind: 'cat', ids: [id] };
    const on = same(picked, src);
    const here = !sub && groups.some((g) => g.top === id);
    return (
      <button key={`${sub ? 's' : 'c'}${id}`} type="button" data-src={`${sub ? 'sub' : 'cat'}:${id}`} data-chip={id} style={secStyle(id)} aria-pressed={on}
        className={`sec-ed-dchip ${sub ? 'sub' : 'cat'}${on ? ' picked' : ''}${here ? ' here' : ''}${found?.id === id ? ' found' : ''}`}>
        <span aria-hidden="true">{iconOf(id)}</span> {nameOf(id)}
      </button>
    );
  };
  const savedWhere = (it: EditorItem): string | undefined => {
    const key = it.product?.locations?.[layout.id];
    if (!key) return undefined;
    const pl = layout.places.find((p) => p.id === placeIdOf(key));
    if (!pl) return undefined;
    const exact = parseExactKey(key);
    let text = pl.label || 'a shelf';
    if (pl.id === place.id && exact) {
      const sec = sectionAt(groups, pl.kind === 'shelf' || runsAlongX(pl) ? exact.spot.u : exact.spot.v);
      if (sec !== undefined) text += ` · ${nameOf(groups[sec].top)}${it.categoryId && !stocks(stack, it.categoryId, parent) ? ' (out of place)' : ''}`;
    }
    return text;
  };

  // The list: what still needs a place first; items whose kind is on this shelf (outlined in its colour) last.
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return listItems
      .map((it) => ({ it, here: !!it.categoryId && groups.some((g) => stocks(g.ids, it.categoryId!, parent)) }))
      .filter((r) => !q || r.it.item.name.toLowerCase().includes(q))
      .sort((a, b) => Number(a.here) - Number(b.here));
  }, [listItems, groups, parent, query]);
  const shopRows = rows.filter((r) => !r.it.item.done);
  const cartRows = rows.filter((r) => r.it.item.done);
  const itemRow = ({ it, here }: { it: EditorItem; here: boolean }) => {
    const where = savedWhere(it);
    const src: Source = { kind: 'item', itemId: it.item.id };
    const top = it.categoryId ? parent(it.categoryId) ?? it.categoryId : undefined;
    return (
      <li key={it.item.id}>
        <input type="checkbox" checked={same(picked, src)} aria-label={`Select ${it.item.name} to move`} title="Select to move (nothing is put in the cart from here)"
          onChange={() => setPicked((cur) => (same(cur, src) ? undefined : src))} />
        <button type="button" className={`sec-ed-grab${here ? ' here' : ''}${same(picked, src) ? ' picked' : ''}${heldId === it.item.id ? ' held' : ''}`} data-src={`item:${it.item.id}`} aria-pressed={same(picked, src)}
          style={here && top ? secStyle(top) : undefined} title={here ? 'Its kind is on this shelf' : undefined}>
          <b>{it.item.name}</b>
          <small className={where ? 'saved' : undefined}>{where ? `Saved: ${where}` : it.categoryId ? nameOf(it.categoryId) : 'No kind yet'}</small>
        </button>
        {where && it.product && <button type="button" className="link" onClick={() => say(`Forgot where ${it.item.name} is.`, onForgetItem(it.product!.id))}>Forget</button>}
      </li>
    );
  };

  /** Opens a category's row and scrolls it into view, ready to drag. */
  const reveal = (id: string) => {
    const c = categories.find((x) => x.id === id);
    if (!c) return;
    const src: Source = c.parent ? { kind: 'sub', id } : { kind: 'cat', ids: [id] };
    setPicked(src);
    setMore(c.parent ?? (subsOf(id).length ? id : undefined));
    setFound({ id, n: Date.now() });
  };
  useEffect(() => {
    if (!found || tab !== 'cats') return;
    const raf = requestAnimationFrame(() => {
      const el = bodyRef.current?.querySelector<HTMLElement>(`[data-chip="${CSS.escape(found.id)}"]`);
      el?.scrollIntoView({ block: categories.find((x) => x.id === found.id)?.parent ? 'center' : 'start', behavior: 'smooth' });
    });
    const t = window.setTimeout(() => setFound(undefined), 2400);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, tab]);

  /** Items (by name or another name they go by) whose kind matches what was typed: "cheddar" finds Cheese. */
  const findItems = (text: string) => {
    const q = normalize(text);
    if (!q) return [];
    const seen = new Set<string>();
    const out: { id: string; name: string; categoryId: string; rank: number }[] = [];
    const add = (name: string, categoryId: string | undefined, aliases: readonly string[] = []) => {
      if (!categoryId || !categories.some((c) => c.id === categoryId)) return;
      const names = [name, ...aliases].map((n) => normalize(n));
      const hit = names.findIndex((n) => n === q || n.startsWith(q) || n.split(' ').some((w) => w.startsWith(q)) || n.includes(q));
      if (hit < 0) return;
      const key = `${name.toLowerCase()}|${categoryId}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ id: key, name, categoryId, rank: names[hit] === q ? 0 : names[hit].startsWith(q) ? 1 : 2 });
    };
    for (const it of listItems) add(it.item.name, it.categoryId ?? it.product?.categoryId, it.product?.aliases);
    for (const p of products) add(p.name, p.categoryId, p.aliases);
    return out.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name)).slice(0, 8);
  };

  // Placing an item is one job: only the map is offered (to pick another shelf), not the category, tool or list drawers.
  const shownTab = placing ? 'map' : tab;
  const drawer = shownTab === 'cats' ? (
    <div className="sec-ed-body" role="tabpanel" aria-label="Categories" onPointerDown={press$} ref={bodyRef}>
      <CategoryPicker
        categories={categories as Category[]}
        onPick={(id) => { if (id) reveal(id); }}
        iconOf={iconOf}
        label="Find another category"
        placeholder="Find a category or an item…"
        itemMatches={findItems}
        clearOnPick
      />
      {tops.map((c) => {
        const subs = subsOf(c.id);
        const open = more === c.id;
        return (
          <div key={c.id} className="sec-ed-catrow">
            {catChip(c.id, false)}
            {subs.length > 0 && (
              <button type="button" className="sec-ed-more" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${nameOf(c.id)} subcategories`} onClick={() => setMore(open ? undefined : c.id)}>
                {subs.length} <Icon name={open ? 'chevron-up' : 'chevron-down'} />
              </button>
            )}
            {open && <div className="sec-ed-subs">{subs.map((s) => catChip(s.id, true))}</div>}
          </div>
        );
      })}
      <p className="muted small">Between sections: a new section. A subcategory there starts its category’s section with the subcategory listed under it. An item can go on any section. One that doesn’t belong shows under it with its own kind. A section made by an item goes when its last item does; one you drop here stays.</p>
    </div>
  ) : shownTab === 'tools' ? (
    <div className="sec-ed-body" role="tabpanel" aria-label="Tools">
      <label className="field">
        <span>{place.kind === 'shelf' ? 'Shelf label' : 'Area label'}</span>
        <input value={place.baseLabel ?? place.label} onChange={(e) => onChange({ patch: { label: e.target.value } })} />
      </label>
      {side && (
        <label className="field">
          <span>Aisle name (both sides)</span>
          <span className="sec-ed-aisle">
            <input value={side.aisle} onChange={(e) => onChange({ aisle: { id: side.aisleId, label: e.target.value } })} placeholder="e.g. Aisle 5" />
            <button type="button" className="btn" onClick={() => say(`Took the name off “${side.aisle}”. The shelves stay.`, onChange({ aisle: { id: side.aisleId, remove: true } }))}>Remove name</button>
          </span>
        </label>
      )}
      <div className="sec-ed-tools">
        <button type="button" className="btn" onClick={() => { setTab('cats'); say('Drag a category between sections, or tap one and then tap the strip.'); }}>Add a section</button>
        <button type="button" className="btn" disabled={sel === undefined} onClick={() => { if (sel !== undefined) removeSection(sel); }}>Remove section</button>
        <button type="button" className="btn danger" disabled={!groups.length} onClick={() => {
          say('Sections cleared. Saved items stay on the shelf.', onChange({ patch: stackPatch([]) }));
          setSel(undefined);
        }}>Clear all</button>
        <button type="button" className="btn" disabled={!side?.other} onClick={() => side?.other && onPlace(side.other.id)}>Other side</button>
      </div>
      <div className="field">
        <span>Kept</span>
        <div className="segmented" role="group" aria-label="Kept">
          {([undefined, 'chilled', 'frozen'] as const).map((t) => (
            <button key={String(t)} type="button" className={place.temp === t ? 'active' : ''} aria-pressed={place.temp === t} onClick={() => onChange({ patch: { temp: t } })}>
              {t === undefined ? 'Room temperature' : <><Icon name={t === 'chilled' ? 'refrigerator' : 'snowflake'} /> {t === 'chilled' ? 'Fridge' : 'Freezer'}</>}
            </button>
          ))}
        </div>
      </div>
      {held.length > 0 && (
        <div className="field">
          <span>Also holds, from items put here</span>
          <ul className="holds-list">
            {held.map(([id, n]) => (
              <li key={id}>
                <span>{iconOf(id)} {nameOf(id)} <span className="muted small">({n} item{n === 1 ? '' : 's'})</span></span>
                <button type="button" className="btn small" aria-label={`Make ${nameOf(id)} a section`} onClick={() => say(`${nameOf(id)} is now a section.`, onChange({ patch: stackPatch([...groups, ...groupStack([id], parent)]) }))}>Make a section</button>
                <button type="button" className="icon" aria-label={`Not here: ${nameOf(id)}`} onClick={() => say(`${nameOf(id)} won’t be learned here.`, onChange({ patch: { hides: [...(place.hides ?? []).filter((h) => h !== id), id] } }))}><Icon name="x" /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {place.kind === 'shelf' && (
        <div className="field">
          <span>Stocked from</span>
          <div className="segmented" role="group" aria-label="Stocked from">
            {([undefined, 1, -1] as const).map((back) => {
              const v = place.orientation === 'vertical';
              const text = back === undefined ? 'Both sides' : back === 1 ? (v ? 'Left only' : 'Top only') : (v ? 'Right only' : 'Bottom only');
              return <button key={String(back)} type="button" className={place.back === back ? 'active' : ''} aria-pressed={place.back === back} onClick={() => onChange({ patch: { back } as Partial<Place> })}>{text}</button>;
            })}
          </div>
        </div>
      )}
    </div>
  ) : shownTab === 'list' ? (
    <div className="sec-ed-body" role="tabpanel" aria-label="List" onPointerDown={press$}>
      <div className="sec-ed-search">
        <Icon name="search" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your list" aria-label="Search your list" />
        {query && <button type="button" className="icon" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="x" /></button>}
      </div>
      {listItems.length === 0 && <p className="muted small">Nothing on the list.</p>}
      {listItems.length > 0 && rows.length === 0 && <p className="muted small">No items match “{query}”.</p>}
      {shopRows.length === 0 && cartRows.length > 0 && !query && <p className="muted small">Nothing left to buy.</p>}
      <ul className="sec-ed-items">
        {shopRows.map(itemRow)}
      </ul>
      {cartRows.length > 0 && (
        <details className="sec-ed-cart-list" open>
          <summary>In the cart ({cartRows.length})</summary>
          <ul className="sec-ed-items">
            {cartRows.map(itemRow)}
          </ul>
        </details>
      )}
      <p className="muted small">Tick an item, or press and hold it, then drag it onto any section to say where it is, even one where it doesn’t belong. Swiping scrolls the list. Outlined items are kinds this shelf already stocks, listed last. Nothing goes in the cart from here.</p>
    </div>
  ) : shownTab === 'map' ? (
    <div className="sec-ed-body" role="tabpanel" aria-label="Map">
      <div className="sec-ed-minimap">
        <StoreMap layout={layout} look={look} selectedId={place.id} pulseId={place.id} onPlaceTap={(p) => { setSel(undefined); onPlace(p.id); }} />
      </div>
      <p className="muted small">{placing ? 'Not this one? Tap another shelf on the map.' : 'The highlighted part is the one you’re editing. Tap another to jump to it.'}</p>
    </div>
  ) : null;

  const confirmedName = confirmOn && groups[confirmOn.index] ? nameOf(groups[confirmOn.index].top) : undefined;
  const placingHint = placing && picked?.kind === 'item' && picked.itemId === placing.item.id
    ? (confirmOn
      ? `${placing.item.name} is on ${confirmedName ?? 'this section'}. Tap that section to confirm.`
      : `Tap “Tap here to place ${placing.item.name}”, or tap a section.`)
    : undefined;
  const hintText = hint?.text
    ?? placingHint
    ?? (picked ? `Tap the strip to put ${labelOf(picked)} there. Tap it again to cancel.` : undefined);
  const bySection = (a: { section?: number; product: Product }, b: { section?: number; product: Product }) =>
    (a.section ?? 1e9) - (b.section ?? 1e9) || a.product.name.localeCompare(b.product.name);
  const shown = savedOpen === null ? [] : savedOpen === 'all' ? [...onShelf].sort(bySection) : onShelf.filter((o) => o.section === savedOpen).sort(bySection);
  const savedTitle = typeof savedOpen === 'number' && groups[savedOpen] ? `Saved in ${nameOf(groups[savedOpen].top)}` : savedOpen === 'all' ? 'All saved items' : 'Saved items';
  // When the last item leaves the list, the card closes with it.
  useEffect(() => { if (savedOpen !== null && !shown.length) setSavedOpen(null); }, [savedOpen, shown.length]);
  const selGroup = sel !== undefined ? groups[sel] : undefined;

  return (
    <section className={`sec-ed${drag ? ' dragging' : ''}`} aria-label="Sections">
      <div className="sec-ed-titlebar mode-bar">
        <button type="button" className="sec-ed-step" aria-label="Previous shelf" disabled={at <= 0} onClick={() => go(-1)}>‹</button>
        <h3 aria-live="polite">{title}{place.temp && <small> · {place.temp === 'frozen' ? 'Freezer' : 'Fridge'}</small>}</h3>
        <button type="button" className="sec-ed-step" aria-label="Next shelf" disabled={at < 0 || at >= order.length - 1} onClick={() => go(1)}>›</button>
        {!placing && <button type="button" className="sec-ed-step sec-ed-all-btn" aria-label="All saved items" title="All saved items, by section" disabled={!onShelf.length}
          aria-expanded={savedOpen === 'all'} onClick={() => setSavedOpen((cur) => (cur === 'all' ? null : 'all'))}>
          <Icon name="list-checks" />{onShelf.length > 0 && <b>{onShelf.length}</b>}
        </button>}
        {placing && confirmOn && <button type="button" className="btn" onClick={undoConfirm}>Cancel</button>}
        {placing
          ? <button type="button" className="btn sec-ed-back" onClick={leavePlacing}><Icon name="chevron-left" /> Back</button>
          : <DoneButton onClick={onDone} />}
      </div>
      <div className="sec-ed-stage">
        {due && onExtend && onKeep && <ExtendCard compact due={due} onExtend={() => onExtend(due)} onKeep={() => onKeep(due)} />}
        {strip}
        {hintText && <p className={`sec-ed-hint${hint ? (hint.ok ? ' live' : ' warn') : ''}`} role="status" aria-live="polite">{hintText}</p>}
        {!placing && selGroup && sel !== undefined && (
          <div className="sec-ed-card" role="group" aria-label="Selected section">
            <span className="grow"><b>{nameOf(selGroup.top)}</b> · {selGroup.auto ? 'while stocked' : 'pinned'}</span>
            <button type="button" className="icon" aria-label={`Move ${nameOf(selGroup.top)} earlier`} disabled={sel === 0} onClick={() => apply({ kind: 'section', index: sel }, { type: 'gap', index: sel - 1 })}><Icon name="arrow-left" /></button>
            <button type="button" className="icon" aria-label={`Move ${nameOf(selGroup.top)} later`} disabled={sel >= groups.length - 1} onClick={() => apply({ kind: 'section', index: sel }, { type: 'gap', index: sel + 2 })}><Icon name="arrow-right" /></button>
            <button type="button" className="btn danger" onClick={() => removeSection(sel)}>Remove</button>
          </div>
        )}
      </div>
      <div className="sec-ed-drawers">
        {!placing && <div className="sec-ed-tabs" role="tablist" aria-label="Editor drawers">
          {([['cats', 'Categories'], ['tools', 'Tools'], ['list', 'List'], ['map', 'Map']] as const).map(([t, text]) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab((cur) => (cur === t ? null : t))}>
              {text} <Icon name={tab === t ? 'chevron-down' : 'chevron-up'} size="0.9rem" />
            </button>
          ))}
        </div>}
        {drawer}
      </div>
      {savedOpen !== null && shown.length > 0 && (
        <div className="sheet-backdrop sec-ed-saved-back" onClick={() => setSavedOpen(null)}>
          <div className="sheet sec-ed-saved" role="dialog" aria-label={savedTitle} onClick={(e) => e.stopPropagation()}>
            <SheetClose onClose={() => setSavedOpen(null)} />
            <h3>{savedTitle}</h3>
            <ul className="sec-ed-saved-list">
              {shown.map((o, k) => {
                const section = o.section !== undefined ? groups[o.section] : undefined;
                const head = savedOpen === 'all' && (k === 0 || shown[k - 1].section !== o.section);
                return (
                  <Fragment key={o.product.id}>
                  {head && <li className="sec-head" role="presentation">{section ? nameOf(section.top) : 'No category'}</li>}
                  <li>
                    <span className="name">{o.product.name}</span>
                    {savedOpen !== 'all' && <span className="where">{section ? nameOf(section.top) : `On this ${place.kind === 'shelf' ? 'shelf' : 'area'}`}</span>}
                    <button type="button" className="link" onClick={() => say(`Forgot where ${o.product.name} is.`, onForgetItem(o.product.id))}>Forget</button>
                  </li>
                  </Fragment>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      {toast && (
        <div className="sec-ed-toast toast-pill" role="status">
          <span>{toast.text}</span>
          {toast.snapshot !== undefined && <button type="button" onClick={() => { onUndo(toast.snapshot); setToast(undefined); }}>Undo</button>}
          <button type="button" className="icon" aria-label="Dismiss" onClick={() => setToast(undefined)}><Icon name="x" /></button>
        </div>
      )}
      {drag && (
        <div className="sec-ed-ghost" style={{ left: drag.x, top: drag.y, '--c': colorFor(drag.src) ?? 'var(--surface)' } as React.CSSProperties} aria-hidden="true">
          {labelOf(drag.src)}
        </div>
      )}
    </section>
  );
}
