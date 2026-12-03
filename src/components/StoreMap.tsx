import { forwardRef, type ReactNode, type SVGProps } from 'react';
import { toGrid } from './screenGrid';

export { toGrid };
import { aisleShelves } from '../core/aisles';
import { footprint, placeNear, sectionShapes, type Segment } from '../core/geometry';
import { isUncategorizedPlace } from '../core/taxonomy';
import type { SectionLook } from '../display';
import type { AisleLabel, Place, Point, Rect, StoreLayout } from '../core/types';

/**
 * A faint, dashed shape for something that could be built: `preview` is what
 * picking up here would build, `next` a shelf you can stamp at the row's
 * spacing, `fill` the shelves you probably walked past. Tappable if `onTap`.
 */
export interface MapGhost {
  rect: Rect;
  kind: 'preview' | 'next' | 'fill' | 'block' | 'wall' | 'lane' | 'cut';
  onTap?: () => void;
  label?: string;
}

/** A small dot marking where items on the list are; `next` for the next stop. */
export interface MapDot {
  x: number;
  y: number;
  next?: boolean;
  /** Drawn dashed: where it is has been assumed, not said. */
  approx?: boolean;
}

interface Props {
  layout: StoreLayout;
  you?: Point;
  /** Where the items on the list are. */
  dots?: MapDot[];
  /** Red pulsing circles: items the shopper asked to pinpoint. */
  pins?: { x: number; y: number }[];
  /** A pin showing a spot being chosen. */
  preview?: { x: number; y: number };
  /** Shelves that could be built, drawn faint and dashed. */
  ghosts?: MapGhost[];
  /** Tapping an aisle label (build mode); without it labels can't be tapped. */
  onAisleTap?: (id: string) => void;
  /** Name chip only. The walkway stays a normal tap (used on the shop list). */
  onAisleSignTap?: (id: string) => void;
  selectedAisleId?: string;
  /** A group of selected aisles (the Select tool). */
  selectedAisleIds?: string[];
  /** Places and aisles the map just added or changed (outlined so they're easy to spot). */
  changedIds?: string[];
  /** The part of the store to show, when zoomed in (the editor); unlike `focus`, the map keeps its size. */
  view?: Rect;
  /** Zoom in on this rectangle (grid units). */
  focus?: Rect;
  /** Colours and icons for category sections. */
  look?: SectionLook;
  /** Tap anywhere: grid coordinates (fractions allowed) and the place there, if any. */
  onMapTap?: (x: number, y: number, place: Place | undefined) => void;
  /** Place to outline, e.g. the current drop target. */
  highlightId?: string;
  /** Place selected for two-tap confirm (pulsing red). */
  pendingId?: string;
  /** The part being edited: a pulsing red outline, stronger than the selection dash. */
  pulseId?: string;
  /** Open-floor cell selected for two-tap confirm (pulsing red). */
  pendingAt?: Point;
  selectedId?: string;
  showGrid?: boolean;
  onPlaceTap?: (place: Place) => void;
  onPlacePointerDown?: (place: Place, e: React.PointerEvent) => void;
  /** Extra SVG drawn on top (editor handles). */
  children?: ReactNode;
  svgProps?: SVGProps<SVGSVGElement>;
}

/** Centre of a grid square, for drawing. */
const c = (v: number) => v + 0.5;

/** The place under a map position (grid units, fractions allowed). */
export function placeUnder(layout: StoreLayout, x: number, y: number): Place | undefined {
  return placeNear(layout, x, y);
}

/**
 * A place's name. Drawn in a layer above every place, so a neighbouring shelf, an outline or the checkouts
 * never cover it.
 */
function PlaceLabel({ place, look }: { place: Place; look?: SectionLook }) {
  if (!place.label) return null;
  const f = footprint(place);
  const isShelf = place.kind === 'shelf';
  const vertical = isShelf ? place.orientation === 'vertical' : f.h > f.w * 1.6;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const run = vertical ? f.h : f.w;
  const thick = vertical ? f.w : f.h;
  const chars = Math.max(1, place.label.length);
  // Shelf labels sit on the shelf itself, so they're as tall as the shelf allows; area labels fit inside the area.
  const size = isShelf
    ? Math.min(0.78, (run / chars) * 1.6)
    : Math.min(1.5, Math.max(0.6, thick * 0.4), (run / chars) * 1.7, thick * 0.8);
  return (
    <text x={cx} y={cy} className={labelClass(place, look)} textAnchor="middle" dominantBaseline="central"
      fontSize={size} transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}>
      {place.label}
    </text>
  );
}

/** A name's classes: as its place's (a wall shelf's name is light on dark, a guess's is faint…). */
function labelClass(place: Place, look?: SectionLook): string {
  const isShelf = place.kind === 'shelf';
  const icons = !!look?.iconOf && sectionShapes(place).some((sec) => look.iconOf!(sec.categoryId));
  const noCat = isUncategorizedPlace(place);
  return ['place-label', isShelf && 'shelf-label', isShelf && place.back && 'wall', place.temp, place.guess && 'guess', noCat && 'uncategorized', icons && 'with-icons'].filter(Boolean).join(' ');
}

/**
 * Aisle signs: a chip for each aisle at its back end (above a vertical aisle, left of a horizontal one), kept inside the
 * store. Their places come from the aisles themselves, so they follow them wherever their shelves go. A sign that would
 * cover another steps further along its own walkway.
 */
export function aisleSigns(aisles: AisleLabel[], store: { width: number; height: number }): Map<string, Rect> {
  const h = 1.3;
  const gap = 0.15;
  const out = new Map<string, Rect>();
  const placed: Rect[] = [];
  const hits = (r: Rect) => placed.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
  for (const a of [...aisles].sort((p, q) => p.x - q.x || p.y - q.y)) {
    const vertical = a.h > a.w;
    const w = Math.max(2.6, a.label.length * 0.58 + 1);
    let r: Rect;
    if (vertical) {
      const cx = Math.min(Math.max(a.x + a.w / 2, w / 2), store.width - w / 2);
      const top = a.y - gap - h;
      r = { x: cx - w / 2, y: top >= 0 ? top : a.y + gap, w, h };
      for (let i = 0; i < 4 && hits(r) && r.y + h + gap + h <= a.y + a.h; i++) r = { ...r, y: r.y + h + gap };
    } else {
      const cy = Math.min(Math.max(a.y + a.h / 2, h / 2), store.height - h / 2);
      const left = a.x - gap - w;
      r = { x: left >= 0 ? left : a.x + gap, y: cy - h / 2, w, h };
      for (let i = 0; i < 4 && hits(r) && r.x + w + gap + w <= a.x + a.w; i++) r = { ...r, x: r.x + w + gap };
    }
    placed.push(r);
    out.set(a.id, r);
  }
  return out;
}

/** Bird's-eye store map in grid units. Drop targets carry `data-drop`. */
export const StoreMap = forwardRef<SVGSVGElement, Props>(function StoreMap(
  { layout, you, dots = [], pins = [], ghosts = [], onAisleTap, onAisleSignTap, selectedAisleId, selectedAisleIds, changedIds, view, preview, focus, look, onMapTap, highlightId, pendingId, pendingAt, pulseId, selectedId, showGrid, onPlaceTap, onPlacePointerDown, children, svgProps },
  ref,
) {
  const pad = focus ? 1.5 : 0.5;
  const box = focus ?? view ?? { x: 0, y: 0, w: layout.width, h: layout.height };
  // Selected aisles show their shelves selected too (they move and turn with them).
  const chosen = new Set([...(selectedAisleIds ?? []), ...(selectedAisleId ? [selectedAisleId] : [])]);
  const selectedAisles = (layout.aisles ?? []).filter((a) => chosen.has(a.id));
  const shelvesOf = new Map(selectedAisles.map((a) => [a.id, aisleShelves(layout, a)]));
  const aisleShelfIds = new Set([...shelvesOf.values()].flat().map((sh) => sh.id));
  const changed = new Set(changedIds ?? []);
  const signs = aisleSigns(layout.aisles ?? [], layout);
  const viewBox = `${box.x - pad} ${box.y - pad} ${box.w + pad * 2} ${box.h + pad * 2}`;
  return (
    <svg
      ref={ref}
      className={`map${focus ? ' zoomed' : ''}${onMapTap ? ' tappable' : ''}`}
      viewBox={viewBox}
      // The whole store sits on the bottom edge: the front (door and checkouts) is always at the bottom.
      preserveAspectRatio={focus ? undefined : 'xMidYMax meet'}
      role="img"
      aria-label={`${layout.name} map`}
      onClick={onMapTap ? (e) => {
        const p = toGrid(e.currentTarget, e.clientX, e.clientY);
        onMapTap(p.x, p.y, placeUnder(layout, p.x, p.y));
      } : undefined}
      {...svgProps}
    >
      <defs>
        <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M 1 0 L 0 0 0 1" className="map-gridline" />
        </pattern>
      </defs>
      <rect width={layout.width} height={layout.height} className="map-floor" rx={0.6} />
      {showGrid && <rect width={layout.width} height={layout.height} fill="url(#grid)" />}

      {layout.places.map((place) => (
        <PlaceShape
          key={place.id}
          place={place}
          backs={closedBack(place)}
          highlighted={highlightId === place.id}
          pending={pendingId === place.id}
          selected={selectedId === place.id || aisleShelfIds.has(place.id) || chosen.has(place.id)}
          changed={changed.has(place.id)}
          look={look}
          pulse={pulseId === place.id}
          onTap={onPlaceTap}
          onPointerDown={onPlacePointerDown}
        />
      ))}

      {(layout.aisles ?? []).map((a) => (
        <g key={a.id} className={`aisle-label${a.guess ? ' guess' : ''}${chosen.has(a.id) ? ' selected' : ''}${changed.has(a.id) ? ' changed' : ''}${onAisleTap ? ' tappable' : ''}`}
          onClick={onAisleTap ? () => onAisleTap(a.id) : undefined}>
          <rect className="aisle-area" x={a.x + 0.1} y={a.y + 0.1} width={a.w - 0.2} height={a.h - 0.2} rx={0.35} />
        </g>
      ))}

      {selectedAisles.map((a) => {
        // One outline round each selected aisle and the shelves that go with it.
        const parts = [a, ...shelvesOf.get(a.id)!.map(footprint)];
        const x = Math.min(...parts.map((r) => r.x));
        const y = Math.min(...parts.map((r) => r.y));
        const w = Math.max(...parts.map((r) => r.x + r.w)) - x;
        const h = Math.max(...parts.map((r) => r.y + r.h)) - y;
        return <rect key={`sel-${a.id}`} className="aisle-group-outline" x={x - 0.2} y={y - 0.2} width={w + 0.4} height={h + 0.4} rx={0.5} />;
      })}

      <g className="place-labels" aria-hidden="true">
        {layout.places.map((place) => <PlaceLabel key={`l-${place.id}`} place={place} look={look} />)}
      </g>

      {ghosts.map((g, i) => {
        const r = g.rect;
        const vertical = r.h > r.w;
        return (
          <g key={`g${i}-${r.x}-${r.y}`} className={`map-ghost ${g.kind}${g.onTap ? ' tappable' : ''}`}
            onClick={g.onTap ? (e) => { e.stopPropagation(); g.onTap!(); } : undefined}>
            {g.onTap && <rect className="hit" x={r.x - 0.6} y={r.y - 0.6} width={r.w + 1.2} height={r.h + 1.2} />}
            <rect x={r.x + 0.08} y={r.y + 0.08} width={r.w - 0.16} height={r.h - 0.16} rx={0.25} />
            {g.label && (
              <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={0.8}
                transform={vertical ? `rotate(-90 ${r.x + r.w / 2} ${r.y + r.h / 2})` : undefined}>{g.label}</text>
            )}
          </g>
        );
      })}

      <Marker point={layout.entrance} label="IN" className="map-entrance" />
      <Marker point={layout.checkout} label="$" className="map-checkout" />

      {dots.map((d, i) => <circle key={`d${i}`} className={`map-dot${d.next ? ' next' : ''}${d.approx ? ' approx' : ''}`} cx={d.x} cy={d.y} r={0.42} />)}

      {pins.map((p, i) => (
        <g key={`p${i}-${p.x}-${p.y}`} className="map-pin">
          <circle cx={p.x} cy={p.y} r={1.6} className="ring" />
          <circle cx={p.x} cy={p.y} r={0.7} />
        </g>
      ))}

      {preview && (
        <g className="map-preview">
          <circle cx={preview.x} cy={preview.y} r={1.1} />
          <circle cx={preview.x} cy={preview.y} r={0.35} className="core" />
        </g>
      )}

      {pendingAt && (
        <g className="place place-pending floor-pending" pointerEvents="none" aria-hidden="true">
          <rect className="pending-frame" x={pendingAt.x - 0.15} y={pendingAt.y - 0.15} width={1.3} height={1.3} rx={0.35} />
          <rect className="pending-frame ring" x={pendingAt.x - 0.15} y={pendingAt.y - 0.15} width={1.3} height={1.3} rx={0.35} />
        </g>
      )}

      {you && (
        <g className="map-you">
          <circle cx={c(you.x)} cy={c(you.y)} r={1.8} className="pulse" />
          <circle cx={c(you.x)} cy={c(you.y)} r={1} />
        </g>
      )}
      {children}
      {/* After the resize handles, so a chip that sits on a shelf end still receives the tap. */}
      <g className="aisle-signs">
        {(layout.aisles ?? []).map((a) => {
          const r = signs.get(a.id)!;
          return (
            <g key={`sign-${a.id}`} data-aisle={a.id} className={`aisle-label aisle-sign${chosen.has(a.id) ? ' selected' : ''}${changed.has(a.id) ? ' changed' : ''}${(onAisleTap || onAisleSignTap) ? ' tappable' : ''}`}
              onClick={(onAisleSignTap ?? onAisleTap) ? () => (onAisleSignTap ?? onAisleTap)!(a.id) : undefined}>
              <rect className="sign-hit" x={r.x - 0.4} y={r.y - 0.4} width={r.w + 0.8} height={r.h + 0.8} />
              <rect className="sign" x={r.x} y={r.y} width={r.w} height={r.h} rx={0.4} />
              <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={0.8}>{a.label}</text>
            </g>
          );
        })}
      </g>
    </svg>
  );
});

/** The closed side of a wall shelf. Back-to-back neighbours share an edge and draw nothing between them. */
function closedBack(place: Place): Segment[] {
  if (place.kind !== 'shelf' || !place.back) return [];
  const edge = place.back < 0 ? 0 : 1;
  const vertical = place.orientation === 'vertical';
  return [vertical
    ? { x1: place.x + edge, y1: place.y, x2: place.x + edge, y2: place.y + place.length }
    : { x1: place.x, y1: place.y + edge, x2: place.x + place.length, y2: place.y + edge }];
}

function PlaceShape({ place, backs, highlighted, pending, pulse, selected, changed, look, onTap, onPointerDown }: {
  place: Place;
  /** Just added or changed by the map: outlined. */
  changed?: boolean;
  /** A wall shelf's closed side, drawn just inside the shelf. */
  backs: Segment[];
  highlighted: boolean;
  /** Two-tap place selection: pulsing red outline. */
  pending?: boolean;
  /** The section editor's mini-map: pulsing red so the part stands out. */
  pulse?: boolean;
  selected: boolean;
  look?: SectionLook;
  onTap?: (p: Place) => void;
  onPointerDown?: (p: Place, e: React.PointerEvent) => void;
}) {
  const f = footprint(place);
  const isShelf = place.kind === 'shelf';
  const vertical = isShelf ? place.orientation === 'vertical' : f.h > f.w * 1.6;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  // The label's size (drawn by PlaceLabel), so section icons can keep clear of it.
  const size = isShelf ? Math.min(0.78, ((vertical ? f.h : f.w) / Math.max(1, place.label.length)) * 1.6) : 0;
  const noCat = isUncategorizedPlace(place);
  const cls = ['place', place.kind, isShelf && place.back && 'wall', place.temp, changed && 'changed', place.guess && 'guess', noCat && 'uncategorized', highlighted && 'drop-over', pending && 'place-pending', pulse && 'pulse-red', selected && 'selected'].filter(Boolean).join(' ');
  const sections = look?.colorOf || look?.iconOf ? sectionShapes(place) : [];
  const pad = 0.6; // easier to tap a thin shelf

  return (
    <g
      className={cls}
      data-drop={place.id}
      onClick={onTap ? () => onTap(place) : undefined}
      onPointerDown={onPointerDown ? (e) => onPointerDown(place, e) : undefined}
    >
      {isShelf && <rect className="hit" x={f.x - pad} y={f.y - pad} width={f.w + pad * 2} height={f.h + pad * 2} />}
      <rect x={f.x} y={f.y} width={f.w} height={f.h} className="place-bg" rx={isShelf ? 0.25 : 0.6} />
      {look?.colorOf && sections.map((sec, i) => {
        const color = look.colorOf!(sec.categoryId);
        if (!color) return null;
        const r = sec.rect;
        const inset = isShelf ? 0.06 : 0.15;
        return (
          <rect key={`c${i}`} className={isShelf ? 'section-shelf' : 'section-band'} x={r.x + inset} y={r.y + inset}
            width={Math.max(0, r.w - inset * 2)} height={Math.max(0, r.h - inset * 2)} rx={0.2} fill={color} />
        );
      })}
      {backs.map((b, i) => {
        // Pull the line just inside the shelf so it reads as the closed side.
        const inX = b.x1 === b.x2 ? (b.x1 === f.x ? 0.12 : -0.12) : 0;
        const inY = b.y1 === b.y2 ? (b.y1 === f.y ? 0.12 : -0.12) : 0;
        return <line key={`b${i}`} className="shelf-back" x1={b.x1 + inX} y1={b.y1 + inY} x2={b.x2 + inX} y2={b.y2 + inY} />;
      })}
      {place.temp && (
        <>
          <rect className="temp-frame" x={f.x + 0.05} y={f.y + 0.05} width={f.w - 0.1} height={f.h - 0.1} rx={isShelf ? 0.25 : 0.6} />
          <text className="temp-badge" x={f.x + f.w - Math.min(0.5, f.w / 2)} y={f.y + f.h - Math.min(0.5, f.h / 2)} textAnchor="middle" dominantBaseline="central"
            fontSize={Math.min(0.8, f.w, f.h)} aria-label={place.temp === 'frozen' ? 'Freezer' : 'Fridge'}>
            {place.temp === 'frozen' ? '❄' : '🧊'}
          </text>
        </>
      )}
      {noCat && (
        <>
          <rect className="uncat-frame" x={f.x + 0.08} y={f.y + 0.08} width={f.w - 0.16} height={f.h - 0.16} rx={isShelf ? 0.2 : 0.5} />
          <text className="uncat-badge" x={f.x + Math.min(0.55, f.w / 2)} y={f.y + Math.min(0.55, f.h / 2)}
            textAnchor="middle" dominantBaseline="central" fontSize={Math.min(0.7, f.w, f.h)}
            aria-label="No category">?</text>
        </>
      )}
      {changed && <rect className="change-frame" x={f.x - 0.35} y={f.y - 0.35} width={f.w + 0.7} height={f.h + 0.7} rx={isShelf ? 0.45 : 0.8} />}
      {(pending || pulse) && (
        <>
          <rect className="pending-frame" x={f.x - 0.4} y={f.y - 0.4} width={f.w + 0.8} height={f.h + 0.8} rx={isShelf ? 0.5 : 0.85} />
          <rect className="pending-frame ring" x={f.x - 0.4} y={f.y - 0.4} width={f.w + 0.8} height={f.h + 0.8} rx={isShelf ? 0.5 : 0.85} />
        </>
      )}
      {look?.iconOf && sections.map((sec, i) => {
        const icon = look.iconOf!(sec.categoryId);
        if (!icon) return null;
        const r = sec.rect;
        const fit = isShelf ? 0.85 : Math.min(1.8, Math.min(r.w, r.h) * 0.55);
        if (fit < 0.6) return null;
        // Icons go at the start of each section, or its end if the start would cover the shelf's label.
        let along = 0;
        if (isShelf) {
          const start = (vertical ? r.y : r.x) + fit * 0.7;
          const end = (vertical ? r.y + r.h : r.x + r.w) - fit * 0.7;
          const half = place.label ? (place.label.length * size * 0.55) / 2 + fit * 0.6 : 0;
          const mid = vertical ? cy : cx;
          along = Math.abs(start - mid) >= half || Math.abs(end - mid) < half ? start : end;
        }
        const x = isShelf ? (vertical ? r.x + r.w / 2 : along) : r.x + fit * 0.75;
        const y = isShelf ? (vertical ? along : r.y + r.h / 2) : r.y + fit * 0.75;
        return (
          <text key={`i${i}`} className="section-icon" x={x} y={y}
            textAnchor="middle" dominantBaseline="central" fontSize={fit}>{icon}</text>
        );
      })}
    </g>
  );
}

function Marker({ point, label, className }: { point: Point; label: string; className: string }) {
  return (
    <g className={`map-marker ${className}`}>
      <rect x={point.x - 0.4} y={point.y - 0.4} width={1.8} height={1.8} rx={0.4} />
      <text x={c(point.x)} y={c(point.y) + 0.38} textAnchor="middle">{label}</text>
    </g>
  );
}
