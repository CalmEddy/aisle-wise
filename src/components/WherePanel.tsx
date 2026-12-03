import { useState } from 'react';
import { acrossRect, describeClue } from '../core/clues';
import { StoreMap } from './StoreMap';
import { guessTemp } from './WhereBar';
import type { AislePos, Clue, Fixture, OpenNear, StoreLayout, Temp } from '../core/types';
import { Icon } from './Icon';
import { SheetClose } from './Dismiss';

type Tab = 'open' | 'endcap' | 'checkout';

const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'endcap', label: 'End-cap' },
  { id: 'checkout', label: 'Checkout' },
];

const FIXTURES: [Fixture, string][] = [['table', 'Table'], ['case', 'Case'], ['stand', 'Stand']];
const PARTS: [AislePos, string][] = [['front', 'Front'], ['middle', 'Middle'], ['back', 'Back']];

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
export function WherePanel({ itemName, categoryId, storeName, layout, recentAisles, lastClue, current, onSave, onLater, onSkip, onStopAsking, queued }: {
  itemName: string;
  categoryId?: string;
  storeName: string;
  /** The store's map (to pick aisles on for "across"). */
  layout?: StoreLayout;
  /** Aisle numbers already used in this store, most used first. */
  recentAisles: string[];
  /** The last answer given, for "Same as last". */
  lastClue?: Clue;
  /** An answer already saved (when changing it). */
  current?: Clue;
  onSave: (clue: Clue) => void;
  onLater?: () => void;
  onSkip: () => void;
  onStopAsking?: () => void;
  /** More items waiting to be placed after this one. */
  queued?: number;
}) {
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
        <SheetClose onClose={onLater ?? onSkip} />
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
          {tab === 'open' && (
            <>
              <p className="muted small where-note">A table, case, or stand, not on a shelf.</p>
              <div className="where-row">
                <span className="where-label">What it is</span>
                {FIXTURES.map(([v, text]) => (
                  <button key={v} type="button" className={`chip${fixture === v ? ' active' : ''}`} aria-pressed={fixture === v} onClick={() => setFixture(v)}>{text}</button>
                ))}
              </div>
              <div className="where-row">
                <span className="where-label">Where</span>
                {(Object.keys(NEAR_LABEL) as OpenNear[]).map((n) => (
                  <button key={n} type="button" className={`chip${near === n && !acrossOn ? ' active' : ''}`} aria-pressed={near === n && !acrossOn}
                    onClick={() => { setAcrossOn(false); setNear(near === n ? undefined : n); }}>
                    {NEAR_LABEL[n]}
                  </button>
                ))}
              </div>
              <div className="where-row">
                <button type="button" className={`chip${acrossOn ? ' active' : ''}`} aria-pressed={acrossOn} onClick={() => setAcrossOn((v) => !v)}>
                  Across aisles…
                </button>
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
                    {PARTS.map(([v, text]) => (
                      <button key={v} type="button" className={`chip${acrossPart === v ? ' active' : ''}`} aria-pressed={acrossPart === v}
                        onClick={() => setAcrossPart(acrossPart === v ? undefined : v)}>{text}</button>
                    ))}
                  </div>
                  <p className="muted small where-note">Aisle numbers, or section letters. The shelves there make way for it on the map.</p>
                </>
              )}
              {fixture === 'case' && (
                <div className="where-row">
                  <span className="where-label">Kept</span>
                  {([undefined, 'chilled', 'frozen'] as const).map((t) => (
                    <button key={String(t)} type="button" className={`chip${temp === t ? ' active' : ''}`} aria-pressed={temp === t} onClick={() => setTemp(t)}>
                      {t === undefined ? 'Shelf' : <><Icon name={t === 'chilled' ? 'refrigerator' : 'snowflake'} /> {t === 'chilled' ? 'Fridge' : 'Freezer'}</>}
                    </button>
                  ))}
                </div>
              )}
              <button className="btn primary wide" disabled={!fixture || (acrossOn && !acrossOk)} onClick={() => fixture && (!acrossOn || acrossOk) && onSave(openClue)}>
                {fixture ? `Save · ${describeClue(openClue)}` : 'Pick what it is'}
              </button>
            </>
          )}
          {tab === 'endcap' && (
            <>
              {aislePicker}
              <div className="where-row">
                <button className="btn primary" disabled={!aisleOk} onClick={() => onSave({ kind: 'endcap', aisle: aisle.trim(), end: 'front' })}>Front end</button>
                <button className="btn primary" disabled={!aisleOk} onClick={() => onSave({ kind: 'endcap', aisle: aisle.trim(), end: 'back' })}>Back end</button>
              </div>
            </>
          )}
          {tab === 'checkout' && (
            <button className="btn primary wide" onClick={() => onSave({ kind: 'checkout' })}>At the checkout</button>
          )}
        </div>

        <div className="where-foot">
          {lastClue && <button className="btn" onClick={() => onSave(lastClue)}>Same as last: {describeClue(lastClue)}</button>}
          {onLater && <button className="btn" onClick={onLater}>Ask later</button>}
          <button className="btn" onClick={onSkip}>Don’t know</button>
        </div>
        {onStopAsking && <button className="link where-stop" onClick={onStopAsking}>Stop asking at {storeName}</button>}
      </div>
    </div>
  );
}
