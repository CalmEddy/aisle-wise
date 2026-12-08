import { useCallback, useEffect, useRef, useState } from 'react';
import { isAisleFloor } from '../core/aisles';
import { exactKey, exactSpotAt, footprint } from '../core/geometry';
import type { HereOption } from '../core/here';
import type { Clue, Place, Point, StoreLayout } from '../core/types';
import type { SectionLook } from '../display';
import { StoreMap } from './StoreMap';
import type { MapSpot } from './WhereBar';
import { Icon } from './Icon';
import { useDismiss } from './Dismiss';

/** Lets ShoppingView drive the main store map while this dock is open. */
export type PlaceMapController = {
  /** Place outlined with the pulsing red selection. */
  pendingId?: string;
  /** Open-floor cell selected for two-tap confirm (pulsing red). */
  pendingAt?: Point;
  /** `at` may be fractional grid coords so the confirm saves the exact tap. */
  tapPlace: (place: Place | undefined, at: Point) => void;
};

/**
 * Map-first "Where was it?". A shelf or area opens the section editor on the first tap.
 * Open floor still takes two taps: once to select the square, again to save the item there.
 * Check-off uses the main shopping map; the review list keeps its own map.
 */
export function PlaceOnMap({
  itemName,
  layout,
  look,
  mapSpots = [],
  here,
  onHere,
  onLater,
  onSkip,
  onCancel,
  onAskAtCheckout,
  onDescribe,
  onSavePlace,
  onSaveClue,
  onSaveFloor,
  onOpenPlace,
  queueHint,
  embedded,
  onMapController,
  children,
}: {
  itemName: string;
  layout: StoreLayout;
  look?: SectionLook;
  mapSpots?: MapSpot[];
  here?: HereOption[];
  onHere?: (o: HereOption) => void;
  /** Cancel (bottom left, also Escape): ask again later. */
  onLater: () => void;
  /** Skip (centre): leave this one unplaced and move on. */
  onSkip?: () => void;
  /** Overrides what Cancel does (a list closes instead of deferring one item). */
  onCancel?: () => void;
  onAskAtCheckout?: () => void;
  onDescribe?: () => void;
  onSavePlace: (spotKey: string) => void;
  onSaveClue?: (clue: Clue) => void;
  /** Confirm open-floor placement at this grid cell. */
  onSaveFloor?: (at: Point) => void;
  /** A shelf or area opens the section editor on the first tap. */
  onOpenPlace?: (place: Place) => void;
  /** e.g. "2 more" while reviewing a queue */
  queueHint?: string;
  /** Nested in WhereList: show an in-sheet map. */
  embedded?: boolean;
  /** When set (check-off dock), register taps/selection on the main StoreMap. */
  onMapController?: (ctl: PlaceMapController | null) => void;
  /** Extra content between the map and the buttons. */
  children?: React.ReactNode;
}) {
  const cancel = onCancel ?? onLater;
  useDismiss(cancel, !embedded);
  const [standing, setStanding] = useState(false);
  const [pendingId, setPendingId] = useState<string>();
  const [pendingAt, setPendingAt] = useState<Point>();
  const spots = mapSpots.slice(0, 3);
  const hasPlaces = layout.places.length > 0;
  const useMainMap = !embedded && !!onMapController;
  const pending = pendingId ? layout.places.find((p) => p.id === pendingId) : undefined;

  const pendingIdRef = useRef(pendingId);
  pendingIdRef.current = pendingId;
  const pendingAtRef = useRef(pendingAt);
  pendingAtRef.current = pendingAt;
  const saveRef = useRef(onSavePlace);
  saveRef.current = onSavePlace;
  const saveFloorRef = useRef(onSaveFloor);
  saveFloorRef.current = onSaveFloor;
  const openRef = useRef(onOpenPlace);
  openRef.current = onOpenPlace;

  const sameCell = (a: Point | undefined, b: Point) => !!a && a.x === b.x && a.y === b.y;

  const confirmPlace = useCallback((place: Place, at?: Point) => {
    // On to its sections (if it has a section editor), else saved where tapped (or at its centre from OK).
    if ((place.kind === 'shelf' || place.kind === 'area') && openRef.current) {
      openRef.current(place);
    } else {
      const r = footprint(place);
      const pt = at ?? { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      saveRef.current(exactKey(place.id, exactSpotAt(place, pt.x, pt.y)));
    }
    setPendingId(undefined);
  }, []);

  const tapPlace = useCallback((place: Place | undefined, at: Point) => {
    const cell = { x: Math.floor(at.x), y: Math.floor(at.y) };
    if (place) {
      setPendingAt(undefined);
      // A shelf or area opens its sections on the first tap.
      if ((place.kind === 'shelf' || place.kind === 'area') && openRef.current) {
        openRef.current(place);
        setPendingId(undefined);
        return;
      }
      if (pendingIdRef.current === place.id) {
        // Second tap on the same shelf or area is the same as OK.
        confirmPlace(place, at);
        return;
      }
      setPendingId(place.id);
      return;
    }
    // Aisle / walkway: caller moves you there; do not treat as open floor.
    if (isAisleFloor(layout, cell)) {
      setPendingId(undefined);
      setPendingAt(undefined);
      return;
    }
    // Open floor: first tap selects the square; second confirms and saves there.
    setPendingId(undefined);
    if (sameCell(pendingAtRef.current, cell)) {
      saveFloorRef.current?.(cell);
      setPendingAt(undefined);
      return;
    }
    setPendingAt(cell);
  }, [layout, confirmPlace]);

  const canOk = !!pending || !!pendingAt;
  const ok = () => {
    if (pending) confirmPlace(pending);
    else if (pendingAt) { saveFloorRef.current?.(pendingAt); setPendingAt(undefined); }
  };

  useEffect(() => {
    setPendingId(undefined);
    setPendingAt(undefined);
    setStanding(false);
  }, [itemName]);

  useEffect(() => {
    if (!useMainMap || !onMapController) return;
    onMapController({ pendingId, pendingAt, tapPlace });
    return () => onMapController(null);
  }, [useMainMap, onMapController, pendingId, pendingAt, tapPlace]);

  const body = (
    <div
      className={`place-on-map${embedded ? ' embedded' : ''}${useMainMap ? ' main-map' : ''}`}
      role="dialog"
      aria-label={`Where was ${itemName}?`}
      onClick={embedded ? undefined : (e) => e.stopPropagation()}
    >
      <div className="place-on-map-head">
        <div className="place-on-map-title">
          <h2>Where was <b>{itemName}</b>?</h2>
          {queueHint && <span className="muted small">{queueHint}</span>}
        </div>
      </div>

      <p className="muted small place-on-map-hint">
        {standing
          ? 'Pick what to build or save where you’re standing.'
          : !hasPlaces
            ? 'No shelves on the map yet — tap the floor twice to place here, or use Table, end, or checkout…'
            : pending
              ? <>Selected <b>{pending.label || 'this place'}</b> — tap again to confirm.</>
              : pendingAt
                ? 'Selected this spot — tap again to save it here.'
                : 'Tap a shelf or area to place it on a section. Tap open floor twice to put it there.'}
      </p>

      {standing && here && onHere ? (
        <div className="place-on-map-standing" role="group" aria-label="Where I’m standing">
          <button type="button" className="link" onClick={() => setStanding(false)} aria-label="Back">‹</button>
          {here.map((o, i) => (
            <button key={`${o.kind}-${o.label}`} type="button" className={`btn${i === 0 ? ' primary' : ''}`} onClick={() => onHere(o)}>
              {o.label}
            </button>
          ))}
        </div>
      ) : (
        <>
          {hasPlaces && !useMainMap && (
            <div className="place-on-map-map">
              <StoreMap
                layout={layout}
                look={look}
                pendingId={pendingId}
                pendingAt={pendingAt}
                onMapTap={(x, y, place) => tapPlace(place, { x, y })}
              />
            </div>
          )}

          <div className="place-on-map-shortcuts" role="group" aria-label="Shortcuts">
            {spots.map((x) => (
              <button
                key={x.key}
                type="button"
                className="btn map-spot"
                title="Where the map has this kind of thing"
                onClick={() => {
                  if (x.clue && onSaveClue) onSaveClue(x.clue);
                  else if (x.spot) onSavePlace(x.spot);
                }}
              >
                <Icon name="map-pin" /> {x.label}
              </button>
            ))}
            {here && here.length > 0 && onHere && (
              <button type="button" className="btn" onClick={() => setStanding(true)}>
                <Icon name="person-standing" /> Where I’m standing
              </button>
            )}
            {onDescribe && (
              <button type="button" className="btn" onClick={onDescribe}>Table, end, or checkout…</button>
            )}
            {onAskAtCheckout && (
              <button type="button" className="link place-on-map-checkout" onClick={onAskAtCheckout}>
                Ask me at checkout
              </button>
            )}
          </div>
        </>
      )}

      {children}
      <div className="dialog-foot" role="group" aria-label="Actions">
        <button type="button" className="btn" onClick={cancel}>Cancel</button>
        {onSkip && <button type="button" className="btn" onClick={onSkip}>Skip</button>}
        <button type="button" className="btn primary" disabled={!canOk} onClick={ok}>OK</button>
      </div>
    </div>
  );

  if (embedded) return body;
  return (
    <div className="place-on-map-dock" onClick={(e) => e.stopPropagation()}>
      {body}
    </div>
  );
}
