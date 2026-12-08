import { useMemo, useRef, useState } from 'react';
import { aisleShelves } from '../core/aisles';
import { acrossRect, describeClue } from '../core/clues';
import { clampOpenRect, OPEN_AREA_MAX, OPEN_AREA_MIN, planOpenArea, startOpenRect } from '../core/openArea';
import { StoreMap, toGrid } from './StoreMap';
import { guessTemp } from './WhereBar';
import type { AislePos, Clue, Fixture, OpenNear, Product, Rect, StoreLayout, Temp } from '../core/types';
import { footprint } from '../core/geometry';
import { Icon } from './Icon';
import { useDismiss } from './Dismiss';

type Tab = 'open' | 'endcap' | 'checkout';

const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'endcap', label: 'End-cap' },
  { id: 'checkout', label: 'Checkout' },
];

const FIXTURES: [Fixture, string][] = [['table', 'Table'], ['case', 'Case'], ['stand', 'Stand']];
const PARTS: [AislePos, string][] = [['front', 'Front'], ['middle', 'Middle'], ['back', 'Back']];

const FIXTURE_NAME: Record<Fixture, string> = { table: 'Table', case: 'Case', stand: 'Stand' };

/** Pick one of a few: radio buttons (click the chosen one again to clear when `clearable`). */
function Radios<T extends string>({ name, options, value, onPick, clearable }: {
  name: string;
  options: { id: T; label: React.ReactNode }[];
  value: T | undefined;
  onPick: (v: T | undefined) => void;
  clearable?: boolean;
}) {
  return (
    <>
      {options.map((o) => (
        <label key={o.id} className="check radio-check">
          <input type="radio" name={name} checked={value === o.id} onChange={() => onPick(o.id)}
            onClick={() => { if (clearable && value === o.id) onPick(undefined); }} />
          <span>{o.label}</span>
        </label>
      ))}
    </>
  );
}

/** "5" or "12B" from an aisle's label ("Aisle 5"). */
const aisleNo = (label: string) => /(\d+[A-Z]?)\s*$/i.exec(label)?.[1]?.toUpperCase();

const NEAR_LABEL: Record<OpenNear, string> = {
  entrance: 'Near the door',
  middle: 'In the middle',
  far: 'On the far side',
  back: 'By the back wall',
};

/** Aisle, wall, and category answers live on the map. This sheet no longer edits them. */
const ON_MAP = new Set(['aisle', 'wall', 'dept', 'shelf', 'freezer', 'display']);

/** Which of the three chips an existing answer opens on. */
function tabFor(c: Clue): Tab {
  if (c.kind === 'endcap') return 'endcap';
  if (c.kind === 'checkout') return 'checkout';
  return 'open';
}

/**
 * "Where was it?" for what a shelf section cannot say: a table, case, or stand,
 * an end-cap, or the checkout. Aisle, wall, and category are placed on the map.
 */
export function WherePanel({ itemName, categoryId, storeName, layout, products = [], recentAisles, lastClue, current, onSave, onPlaceArea, onLater, onSkip, onStopAsking, queued }: {
  itemName: string;
  categoryId?: string;
  storeName: string;
  /** The store's map (to pick aisles on for "across"). */
  layout?: StoreLayout;
  /** The master list (cutting shelves under a dropped area moves the spots saved on them). */
  products?: Product[];
  /** Aisle numbers already used in this store, most used first. */
  recentAisles: string[];
  /** The last answer given, for "Same as last". */
  lastClue?: Clue;
  /** An answer already saved (when changing it). */
  current?: Clue;
  onSave: (clue: Clue) => void;
  /** With a map: "Open" is an area dragged onto it (shelves under it are cut) instead of described in words. */
  onPlaceArea?: (rect: Rect, opts: { label?: string; temp?: Temp }) => void;
  onLater?: () => void;
  onSkip: () => void;
  onStopAsking?: () => void;
  /** More items waiting to be placed after this one. */
  queued?: number;
}) {
  useDismiss(onLater ?? onSkip);
  const startTab: Tab = current ? tabFor(current) : 'open';
  const [tab, setTab] = useState<Tab>(startTab);
  const [aisle, setAisle] = useState(current?.kind === 'endcap' ? current.aisle : '');
  const [temp, setTemp] = useState<Temp | undefined>(
    current ? (current.kind === 'freezer' ? 'frozen' : 'temp' in current ? current.temp : undefined) : guessTemp(categoryId),
  );
  const [near, setNear] = useState<OpenNear | undefined>(current?.kind === 'open' && !current.across ? current.near : undefined);
  const [fixture, setFixture] = useState<Fixture | undefined>(current?.kind === 'open' ? current.fixture : undefined);
  const [acrossOn, setAcrossOn] = useState(current?.kind === 'open' && !!current.across);
  const [from, setFrom] = useState(current?.kind === 'open' && current.across ? current.across.from : recentAisles[0] ?? '');
  const [to, setTo] = useState(current?.kind === 'open' && current.across ? current.across.to : recentAisles[0] ?? '');
  const [acrossPart, setAcrossPart] = useState<AislePos | undefined>(current?.kind === 'open' && current.across ? current.across.part : 'middle');
  const [tapsAcross, setTapsAcross] = useState(0);
  const [end, setEnd] = useState<'front' | 'back' | undefined>(current?.kind === 'endcap' ? current.end : undefined);

  // ----- on the map: a draggable area for "Open", a tapped aisle or shelf for "End-cap" -----
  const mapMode = !!layout && !!onPlaceArea;
  const [rect, setRect] = useState<Rect | undefined>(() => (mapMode && layout ? startOpenRect(layout) : undefined));
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const areaName = fixture
    ? `${FIXTURE_NAME[fixture]} ${(layout?.places.filter((p) => p.kind === 'area' && p.label.startsWith(FIXTURE_NAME[fixture])).length ?? 0) + 1}`
    : undefined;
  const plan = useMemo(
    () => (mapMode && layout && rect ? planOpenArea(layout, products, rect, { label: areaName, ...(fixture === 'case' && temp && { temp }), categoryId }) : undefined),
    [mapMode, layout, products, rect, areaName, fixture, temp, categoryId],
  );
  const resize = (dw: number, dh: number) => setRect((r) => r && layout && clampOpenRect(layout, { ...r, w: r.w + dw, h: r.h + dh }));
  const dragHandlers = {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      if (!rect || !layout) return;
      const pt = toGrid(e.currentTarget, e.clientX, e.clientY);
      const inside = pt.x >= rect.x && pt.x < rect.x + rect.w && pt.y >= rect.y && pt.y < rect.y + rect.h;
      grab.current = inside ? { dx: pt.x - (rect.x + rect.w / 2), dy: pt.y - (rect.y + rect.h / 2) } : { dx: 0, dy: 0 };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not everywhere */ }
      setRect(clampOpenRect(layout, { ...rect, x: pt.x - grab.current.dx - rect.w / 2, y: pt.y - grab.current.dy - rect.h / 2 }));
    },
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      const g = grab.current;
      if (!g || !rect || !layout) return;
      const pt = toGrid(e.currentTarget, e.clientX, e.clientY);
      setRect(clampOpenRect(layout, { ...rect, x: pt.x - g.dx - rect.w / 2, y: pt.y - g.dy - rect.h / 2 }));
    },
    onPointerUp: () => { grab.current = null; },
    onPointerCancel: () => { grab.current = null; },
  };
  const aisleNos = layout?.aisles?.map((a) => aisleNo(a.label)).filter(Boolean) ?? [];
  const endcapOnMap = !!layout && aisleNos.length > 0;
  const aisleOfPlace = (placeId: string): string | undefined => {
    const m = /^g-shelf-([^-~]+)-[LR]/.exec(placeId);
    if (m) return m[1].toUpperCase();
    const a = layout?.aisles?.find((x) => aisleShelves(layout, x).some((s) => s.id === placeId));
    return a && aisleNo(a.label);
  };
  const selectedAisle = layout?.aisles?.find((a) => aisleNo(a.label) === aisle.trim().toUpperCase());

  const aisleOk = aisle.trim().length > 0;
  const onMap = current && ON_MAP.has(current.kind) ? describeClue(current) : undefined;
  const caseTemp = fixture === 'case' && temp ? { temp } : {};
  const acrossOk = acrossOn && from.trim() && (to.trim() || from.trim());
  const tapAcross = (x: string) => {
    if (tapsAcross % 2 === 0) { setFrom(x); setTo(x); } else setTo(x);
    setTapsAcross((n) => n + 1);
  };
  const across = acrossOn
    ? { from: from.trim().toUpperCase(), to: (to.trim() || from.trim()).toUpperCase(), ...(acrossPart && { part: acrossPart }) }
    : undefined;
  const acrossPreview = across && layout && from.trim() ? acrossRect(layout, across) : undefined;
  const openClue: Clue = across
    ? { kind: 'open', across, ...(fixture && { fixture }), ...caseTemp }
    : { kind: 'open', ...(near && { near }), ...(fixture && { fixture }), ...caseTemp };

  /** What OK does on the open tab, or nothing until a choice has been made. */
  const okAction: (() => void) | undefined =
    tab === 'open' && mapMode && rect ? () => onPlaceArea?.(rect, { label: areaName, ...(fixture === 'case' && temp && { temp }) })
    : tab === 'open' && !mapMode ? (fixture && (!acrossOn || acrossOk) ? () => onSave(openClue) : undefined)
    : tab === 'endcap' ? (aisleOk && end ? () => onSave({ kind: 'endcap', aisle: aisle.trim(), end }) : undefined)
    : tab === 'checkout' ? () => onSave({ kind: 'checkout' })
    : undefined;

  const aislePicker = (
    <div className="where-aisle">
      <div className="where-row">
        <span className="where-label">Aisle</span>
        {recentAisles.slice(0, 6).map((a) => (
          <button key={a} className={`chip${aisle === a ? ' active' : ''}`} onClick={() => setAisle(a)}>{a}</button>
        ))}
        <input className="where-num" value={aisle} onChange={(e) => setAisle(e.target.value.slice(0, 8))} inputMode="text"
          placeholder="#" aria-label="Aisle number" />
      </div>
    </div>
  );

  return (
    <div className="sheet-backdrop" onClick={onLater ?? onSkip}>
      <div className="sheet where-panel" role="dialog" aria-label={`Where was ${itemName}?`} onClick={(e) => e.stopPropagation()}>
        <div className="where-head">
          <h2>Where was <b>{itemName}</b>?</h2>
          {queued ? <span className="muted small">{queued} more after this</span> : null}
        </div>
        {onMap && <p className="muted small where-note">On the map: {onMap}</p>}
        <div className="where-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'chip active' : 'chip'} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="where-body">
          {tab === 'open' && mapMode && layout && rect && plan && (
            <>
              <div className="where-row">
                <span className="where-label">What it is</span>
                <Radios name="fixture" options={FIXTURES.map(([id, label]) => ({ id, label }))} value={fixture} onPick={setFixture} clearable />
              </div>
              {fixture === 'case' && (
                <div className="where-row">
                  <span className="where-label">Kept</span>
                  <Radios name="kept" value={temp ?? 'shelf'} onPick={(v) => setTemp(v === 'shelf' ? undefined : (v as Temp))}
                    options={[{ id: 'shelf', label: 'Shelf' }, { id: 'chilled', label: <><Icon name="refrigerator" /> Fridge</> }, { id: 'frozen', label: <><Icon name="snowflake" /> Freezer</> }]} />
                </div>
              )}
              <p className="muted small where-note" role="status" aria-live="polite">
                Drag it to where it is. {plan.cut ? `${plan.cut} shel${plan.cut === 1 ? 'f is' : 'ves are'} cut to make room.` : 'Shelves under it are cut to make room.'}
              </p>
              <div className="placement-map open-map">
                <StoreMap
                  layout={plan.layout}
                  ghosts={[{ rect: footprint(plan.area), kind: 'block', label: plan.area.label }]}
                  svgProps={{ className: 'map drawing', ...dragHandlers }}
                />
              </div>
              <div className="where-row open-size">
                <span className="where-label">Size</span>
                <span className="stepper">
                  <button type="button" aria-label="Narrower" disabled={rect.w <= OPEN_AREA_MIN} onClick={() => resize(-1, 0)}><Icon name="minus" /></button>
                  <output aria-label="Width in squares">{rect.w}</output>
                  <button type="button" aria-label="Wider" disabled={rect.w >= OPEN_AREA_MAX} onClick={() => resize(1, 0)}>+</button>
                </span>
                <span className="muted">×</span>
                <span className="stepper">
                  <button type="button" aria-label="Shorter" disabled={rect.h <= OPEN_AREA_MIN} onClick={() => resize(0, -1)}><Icon name="minus" /></button>
                  <output aria-label="Height in squares">{rect.h}</output>
                  <button type="button" aria-label="Taller" disabled={rect.h >= OPEN_AREA_MAX} onClick={() => resize(0, 1)}>+</button>
                </span>
              </div>
            </>
          )}
          {tab === 'open' && !mapMode && (
            <>
              <p className="muted small where-note">A table, case, or stand, not on a shelf.</p>
              <div className="where-row">
                <span className="where-label">What it is</span>
                <Radios name="fixture" options={FIXTURES.map(([id, label]) => ({ id, label }))} value={fixture} onPick={setFixture} />
              </div>
              <div className="where-row">
                <span className="where-label">Where</span>
                <Radios name="near" value={acrossOn ? undefined : near} onPick={(v) => { setAcrossOn(false); setNear(v); }} clearable
                  options={(Object.keys(NEAR_LABEL) as OpenNear[]).map((n) => ({ id: n, label: NEAR_LABEL[n] }))} />
              </div>
              <div className="where-row">
                <label className="check radio-check"><input type="checkbox" checked={acrossOn} onChange={() => setAcrossOn((v) => !v)} /><span>Across aisles…</span></label>
              </div>
              {acrossOn && (
                <>
                  {layout && layout.places.some((p) => /^g-(shelf|sec)-/.test(p.id)) && (
                    <div className="placement-map across-map">
                      <p className="muted small where-note">Tap the first and last aisle it goes across.</p>
                      <StoreMap
                        layout={layout}
                        ghosts={acrossPreview ? [{ rect: acrossPreview, kind: 'preview' }] : []}
                        onAisleTap={(id) => {
                          const a = layout.aisles?.find((x) => x.id === id);
                          const n = a && /(\d+[A-Z]?)\s*$/i.exec(a.label)?.[1];
                          if (n) tapAcross(n.toUpperCase());
                        }}
                        onPlaceTap={(p) => {
                          const m = /^g-sec-(.+)-\d+/.exec(p.id) ?? /^g-shelf-([^-~]+)-[LR]/.exec(p.id);
                          if (m) tapAcross(m[1].toUpperCase());
                        }}
                      />
                    </div>
                  )}
                  <div className="where-row">
                    <span className="where-label">Across</span>
                    <input className="where-num" value={from} onChange={(e) => setFrom(e.target.value.slice(0, 6))} placeholder="#" aria-label="From aisle or section" />
                    <span className="muted">to</span>
                    <input className="where-num" value={to} onChange={(e) => setTo(e.target.value.slice(0, 6))} placeholder="#" aria-label="To aisle or section" />
                  </div>
                  <div className="where-row">
                    <span className="where-label">Part</span>
                    <Radios name="part" value={acrossPart} onPick={setAcrossPart} clearable options={PARTS.map(([id, label]) => ({ id, label }))} />
                  </div>
                  <p className="muted small where-note">Aisle numbers, or section letters. The shelves there make way for it on the map.</p>
                </>
              )}
              {fixture === 'case' && (
                <div className="where-row">
                  <span className="where-label">Kept</span>
                  <Radios name="kept" value={temp ?? 'shelf'} onPick={(v) => setTemp(v === 'shelf' ? undefined : (v as Temp))}
                    options={[{ id: 'shelf', label: 'Shelf' }, { id: 'chilled', label: <><Icon name="refrigerator" /> Fridge</> }, { id: 'frozen', label: <><Icon name="snowflake" /> Freezer</> }]} />
                </div>
              )}
            </>
          )}
          {tab === 'endcap' && (
            <>
              {aislePicker}
              {endcapOnMap && layout ? (
                <div className="placement-map endcap-map">
                  <p className="muted small where-note" role="status" aria-live="polite">
                    {aisleOk ? <>Aisle <b>{aisle.trim().toUpperCase()}</b>. Which end?</> : 'Tap the aisle or a shelf the end-cap is on.'}
                  </p>
                  <StoreMap
                    layout={layout}
                    selectedAisleId={selectedAisle?.id}
                    pulseId={undefined}
                    onAisleTap={(id) => { const n = aisleNo(layout.aisles?.find((x) => x.id === id)?.label ?? ''); if (n) setAisle(n); }}
                    onPlaceTap={(p) => { const n = aisleOfPlace(p.id); if (n) setAisle(n); }}
                  />
                </div>
              ) : null}
              <div className="where-row">
                <span className="where-label">Which end</span>
                <Radios name="end" value={end} onPick={setEnd} options={[{ id: 'front', label: 'Front end' }, { id: 'back', label: 'Back end' }]} />
              </div>
            </>
          )}
          {tab === 'checkout' && <p className="muted small where-note">Bought at the checkout, so not on a shelf. Press OK to save it there.</p>}
        </div>

        <div className="where-extra">
          {lastClue && <button className="btn" onClick={() => onSave(lastClue)}>Same as last: {describeClue(lastClue)}</button>}
          {onStopAsking && <button className="link where-stop" onClick={onStopAsking}>Stop asking at {storeName}</button>}
        </div>
        <div className="dialog-foot" role="group" aria-label="Actions">
          <button type="button" className="btn" onClick={onLater ?? onSkip}>Cancel</button>
          <button type="button" className="btn" onClick={onSkip}>Don’t know</button>
          <button type="button" className="btn primary" disabled={!okAction} onClick={() => okAction?.()}>OK</button>
        </div>
      </div>
    </div>
  );
}
