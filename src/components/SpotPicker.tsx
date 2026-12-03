import { useMemo, useState, type ReactNode } from 'react';
import { choiceForCategory, type ChipChoice } from '../core/chips';
import { kindHomes } from '../core/homes';
import { CategoryChips } from './CategoryChips';
import type { Catalog } from '../core/catalog';
import { exactKey, exactSpotAt, footprint, parseExactKey } from '../core/geometry';
import { resolveSpot } from '../core/locate';
import type { Place, StoreLayout } from '../core/types';
import type { SectionLook } from '../display';
import { StoreMap, type MapGhost } from './StoreMap';
import { Icon } from './Icon';
import { SheetClose } from './Dismiss';

/**
 * Choose where something is: tap a place on the store map to zoom in, then
 * tap the exact spot along the shelf or in the area.
 */
export function SpotPicker({ title, layout, catalog, current, hereKey, kindIds, onPick, onOpenPlace, onCancel, extraActions, look }: {
  title: string;
  look?: SectionLook;
  layout: StoreLayout;
  catalog: Catalog;
  /** Saved spot key, if any. */
  current?: string;
  /** Where the shopper is standing, offered as a shortcut. */
  hereKey?: string;
  /** The categories the item is in: its kind's shelves are numbered on the map, so "is it one of these?" is one tap. */
  kindIds?: readonly string[];
  onPick: (key: string) => void;
  /** A shelf or area opens in the section editor instead of picking an exact spot. */
  onOpenPlace?: (place: Place) => void;
  onCancel: () => void;
  extraActions?: ReactNode;
}) {
  const startPlace = current ? layout.places.find((p) => p.id === current.split(/[:@]/)[0]) : undefined;
  // The item's own kind: if it could be in more than one place, start on the whole store so every number shows.
  const firstKind = (kindIds ?? []).map((id) => catalog.categoryById.get(id)).find((c) => !!c);
  const startHomes = firstKind ? kindHomes(layout, catalog, [firstKind.id]).length : 0;
  const [focus, setFocus] = useState<Place | undefined>(startHomes > 1 ? undefined : startPlace);
  const [chosen, setChosen] = useState<string | undefined>(current && resolveSpot(current, layout, catalog) ? current : undefined);
  const spot = chosen ? resolveSpot(chosen, layout, catalog) : undefined;

  // "Where does this kind live?": the item's own kind first (its shelves are numbered at once), any other kind behind a chip.
  const looks = useMemo(() => new Map(catalog.categories.map((c) => [c.id, { color: c.color, icon: c.icon }])), [catalog.categories]);
  const ownKinds = useMemo(() => (kindIds ?? []).map((id) => catalog.categoryById.get(id)).filter((c): c is NonNullable<typeof c> => !!c).map((c) => choiceForCategory(c, looks)), [kindIds, catalog.categoryById, looks]);
  const [kind, setKind] = useState<ChipChoice | undefined>(ownKinds[0]);
  const [otherKinds, setOtherKinds] = useState(false);
  const homes = useMemo(() => (kind ? kindHomes(layout, catalog, kind.categories) : []), [kind, layout, catalog]);
  // The numbered shelves: a dashed box around each, and a numbered badge above it (the shelf's own label is on it).
  const pad = (n: number) => (n < 2 ? 0.8 : 0);
  const ghosts: MapGhost[] = homes.map((h) => {
    const f = footprint(h.place);
    return { rect: { x: f.x - pad(f.w), y: f.y - pad(f.h), w: f.w + 2 * pad(f.w), h: f.h + 2 * pad(f.h) }, kind: 'next' };
  });
  const badges = homes.map((h, i) => {
    const f = footprint(h.place);
    const up = f.y >= 2.5;
    return { key: h.key, n: i + 1, x: f.x + f.w / 2, y: up ? f.y - 1.6 : f.y + f.h + 1.6, home: h };
  });

  function tap(x: number, y: number, place: Place | undefined) {
    if (!place) return;
    if (onOpenPlace && (place.kind === 'shelf' || place.kind === 'area')) {
      onOpenPlace(place);
      return;
    }
    if (!focus || place.id !== focus.id) setFocus(place);
    setChosen(exactKey(place.id, exactSpotAt(place, x, y)));
  }

  const label = (key: string) => resolveSpot(key, layout, catalog)?.label ?? key;
  const option = (key: string, text: ReactNode) => (
    <button key={key} className={key === chosen ? 'pick active' : 'pick'} onClick={() => onPick(key)}>{text}</button>
  );
  const isExact = !!(chosen && parseExactKey(chosen));

  return (
    <div className="sheet-backdrop" onClick={onCancel}>
      <div className="sheet spot-picker" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <SheetClose onClose={onCancel} />
        <h2>{title}</h2>
        <p className="muted small">
          {onOpenPlace
            ? <>At {layout.name}. Tap a shelf or area. It goes in the section for its kind.</>
            : focus
              ? <>Tap the exact spot in <b>{focus.label || 'this place'}</b>.</>
              : <>At {layout.name}. Tap the shelf or area on the map.</>}
        </p>

        <StoreMap
          layout={layout}
          focus={focus ? footprint(focus) : undefined}
          highlightId={focus?.id}
          preview={spot?.mark}
          look={look}
          ghosts={ghosts}
          onMapTap={tap}
        >
          {badges.map((b) => (
            <g key={b.key} className="home-badge" role="button" aria-label={`${b.n}: ${b.home.place.label || 'place'}`}
              onClick={(e) => {
                e.stopPropagation();
                if (onOpenPlace && (b.home.place.kind === 'shelf' || b.home.place.kind === 'area')) { onOpenPlace(b.home.place); return; }
                setFocus(b.home.place);
                setChosen(b.home.key);
              }}>
              <circle cx={b.x} cy={b.y} r={1.3} />
              <text x={b.x} y={b.y} textAnchor="middle" dominantBaseline="central">{b.n}</text>
            </g>
          ))}
        </StoreMap>

        {kindIds && (
          <div className="kind-row">
            <p className="muted small">
              {kind
                ? (homes.length ? <>Where <b>{kind.label}</b> goes: tap a number, or the map.</> : <>No shelf stocks <b>{kind.label}</b> yet. Tap the map to choose a spot.</>)
                : 'Pick a kind of thing to see where it could go.'}
            </p>
            <div className="chips wrap" role="group" aria-label="Kind of thing">
              {ownKinds.map((c) => (
                <button key={c.key} type="button" className={`cat-chip-btn${kind?.key === c.key ? ' active' : ''}`} aria-pressed={kind?.key === c.key}
                  style={c.color ? ({ '--cat': c.color } as React.CSSProperties) : undefined} onClick={() => { setKind(c); setFocus(undefined); }}>
                  <span aria-hidden="true">{c.icon}</span> {c.label}
                </button>
              ))}
              <button type="button" className="cat-chip-btn more" aria-expanded={otherKinds} onClick={() => setOtherKinds((o) => !o)}>Another kind…</button>
            </div>
            {otherKinds && (
              <CategoryChips categories={catalog.categories} looks={looks} selected={kind?.key} hideEmpty onPick={(c) => { setKind(c); setFocus(undefined); setOtherKinds(false); }} />
            )}
          </div>
        )}

        <div className="spot-choice">
          {spot ? <span><Icon name="map-pin" /> <b>{spot.label}</b></span> : <span className="muted">Nothing chosen yet</span>}
          {focus && <button className="link" onClick={() => setFocus(undefined)}>Whole store</button>}
        </div>
        <div className="sheet-actions">
          {focus && (
            <button className="btn" onClick={() => (onOpenPlace && (focus.kind === 'shelf' || focus.kind === 'area') ? onOpenPlace(focus) : onPick(focus.id))}>Anywhere in {focus.label || 'here'}</button>
          )}
          <span style={{ flex: 1 }} />
          <button className="btn primary" disabled={!chosen || !isExact && chosen === current} onClick={() => chosen && onPick(chosen)}>
            Save this spot
          </button>
        </div>

        {hereKey && option(hereKey, <><Icon name="person-standing" /> Where I am · {label(hereKey)}</>)}
        <details className="pick-more">
          <summary>Or choose from a list</summary>
          {layout.places.map((p) => (
            <div key={p.id} className="pick-group">
              {onOpenPlace && (p.kind === 'shelf' || p.kind === 'area')
                ? <button key={p.id} className="pick" onClick={() => onOpenPlace(p)}>{p.label || 'Unnamed'}</button>
                : option(p.id, p.label || 'Unnamed')}
              {p.categories.length > 1 && p.categories.map((cid) => option(`${p.id}:${cid}`, (
                <span className="sub">{catalog.categoryById.get(cid)?.name ?? cid}</span>
              )))}
            </div>
          ))}
        </details>

        <div className="sheet-actions">
          {extraActions}
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
