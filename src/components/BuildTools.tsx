import { useState, type CSSProperties } from 'react';
import { CategoryChips } from './CategoryChips';
import { chipChoices, firstCategory } from '../core/chips';
import type { Snapshot } from '../App';
import type { LayoutQuestion } from '../core/learn';
import { PAIRINGS } from '../core/labels';
import { LayoutQuestionCard } from './LayoutQuestionCard';
import type { Direction } from '../core/build';
import { BRUSH_LENGTH, BRUSH_PRESETS, MAX_AISLE, MIN_AISLE, type Brush, type SideKind } from '../core/brush';
import type { StoreLayout } from '../core/types';
import { NumberField } from './PlacePanel';
import type { Category, GeneratedMap, SectionShape } from '../core/types';
import type { ShopToolId } from '../core/shopTools';
import { ARROW_ICON, Icon, type IconName } from './Icon';

/** What tapping or dragging on the map does in build mode. */
export type BuildTool = 'walk' | 'select' | 'sections' | 'brush' | 'block' | 'cut' | 'area' | 'entrance' | 'checkout' | 'map';

export const TOOLS: { id: BuildTool; iconName: IconName; label: string; short: string; hint: string }[] = [
  { id: 'walk', iconName: 'map-pin', label: 'Edit', short: 'Edit', hint: 'Tap a shelf, area or aisle to change it. Drag it to move it. Tap the floor to move your pin. Hold the map to change tools.' },
  { id: 'select', iconName: 'square-dashed', label: 'Select many', short: 'Select', hint: 'Drag a box or tap to select. Drag the selection to move it. Group so things move together.' },
  { id: 'sections', iconName: 'layers', label: 'Sections', short: 'Sections', hint: 'Opens the selected shelf, area or aisle to say what is on it. Nothing selected: the first shelf.' },
  { id: 'brush', iconName: 'paintbrush', label: 'Aisle brush', short: 'Brush', hint: 'Arrows paint your left and right side, 4 squares a step.' },
  { id: 'block', iconName: 'layout-list', label: 'Shelf block', short: 'Block', hint: 'Drag a rectangle once. Tap inside to move; drag corners to resize (along = length, across = how many shelves).' },
  { id: 'cut', iconName: 'scissors', label: 'Cut aisles', short: 'Cut', hint: 'Drag a box across a block of aisles to make a cross aisle through them.' },
  { id: 'area', iconName: 'layout-grid', label: 'Area', short: 'Area', hint: 'Drag a rectangle for a region without shelves (Produce, Bakery…). Move and resize like a shelf block.' },
  { id: 'entrance', iconName: 'door-open', label: 'Entrance', short: 'Door', hint: 'Tap where shoppers come in (or drag IN in Edit).' },
  { id: 'checkout', iconName: 'dollar-sign', label: 'Checkout', short: 'Pay', hint: 'Tap where shoppers pay (or drag $ in Edit).' },
  { id: 'map', iconName: 'sliders-horizontal', label: 'Map settings', short: 'Map', hint: 'The map’s size, numbering, walls and how it learns from trips.' },
];

/** Draw, then change what's there, then the store itself. */
const TOOL_GROUPS: { label: string; ids: BuildTool[] }[] = [
  { label: 'Draw', ids: ['brush', 'block', 'area', 'cut'] },
  { label: 'Change', ids: ['walk', 'select', 'sections'] },
  { label: 'Store', ids: ['entrance', 'checkout', 'map'] },
];

/** Icons for the shop-map long-press. The label sits under the icon. */
const SHOP_ICONS: Record<ShopToolId, IconName> = {
  sections: 'layers',
  move: 'arrow-up-right',
  resize: 'maximize',
  turn: 'rotate-cw',
  renumber: 'hash',
  delete: 'trash-2',
  shelf: 'layout-list',
  area: 'layout-grid',
  brush: 'paintbrush',
  cut: 'scissors',
  door: 'door-open',
  checkout: 'dollar-sign',
};

const SHOP_LABEL: Record<ShopToolId, string> = {
  sections: 'Sections',
  move: 'Move',
  resize: 'Resize',
  turn: 'Turn',
  renumber: 'Renumber',
  delete: 'Delete',
  shelf: 'Shelf',
  area: 'Area',
  brush: 'Aisle brush',
  cut: 'Cut aisles',
  door: 'Door',
  checkout: 'Checkout',
};

/** Icon grid for one long-press on the shop map. Edit map keeps ToolMenu. */
export function ShopToolMenu({ ids, onPick, onClose, style }: {
  ids: ShopToolId[];
  onPick: (id: ShopToolId) => void;
  onClose: () => void;
  style?: CSSProperties;
}) {
  return (
    <div className="tool-menu shop-tool-menu" role="menu" aria-label="Map tools" style={style}>
      {ids.map((id) => (
        <button key={id} type="button" className={id === 'delete' ? 'danger' : undefined} aria-label={SHOP_LABEL[id]}
          onClick={() => { onPick(id); onClose(); }}>
          <Icon name={SHOP_ICONS[id]} size="1.25rem" />
          <span>{SHOP_LABEL[id]}</span>
        </button>
      ))}
    </div>
  );
}

/** Every build tool, opened by a long press on the map or the tool button in the top bar. */
export function ToolMenu({ tool, setTool, onClose, style }: {
  tool: BuildTool;
  setTool: (t: BuildTool) => void;
  onClose: () => void;
  style?: CSSProperties;
}) {
  const byId = new Map(TOOLS.map((t) => [t.id, t]));
  return (
    <div className="tool-menu" role="menu" aria-label="Build tools" style={style}>
      {TOOL_GROUPS.map((group) => (
        <div key={group.label} className="tool-menu-group" role="group" aria-label={group.label}>
          <p className="tool-menu-label">{group.label}</p>
          {group.ids.map((id) => {
            const t = byId.get(id)!;
            return (
              <button key={t.id} type="button" className={tool === t.id ? 'active' : ''} aria-pressed={tool === t.id}
                aria-label={t.label} onClick={() => { setTool(t.id); onClose(); }}>
                <Icon name={t.iconName} size="1.25rem" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Store-wide settings and actions, from the old Store layout screen. */
export interface StoreApi {
  layouts: StoreLayout[];
  renameStore: (name: string) => void;
  resizeStore: (width: number, height: number) => void;
  copyStore: () => void;
  deleteStore: () => boolean;
  /** The store card: name, address, notes. */
  setDetails: (patch: Partial<Pick<StoreLayout, 'name' | 'address' | 'notes'>>) => void;
  /** Remember where the store is (from the phone), or forget it. */
  setLocation: (mode: 'here' | 'clear') => void;
  /** Deletes the store without asking again; returns what Undo restores. */
  deleteNow: () => Snapshot | undefined;
  shareStore: () => void;
  resetDemo: () => Snapshot;
  isDemo: boolean;
  /** The map generated from aisle answers ("Where was it?"), if any. */
  gen?: GeneratedMap;
  setGen: (patch: Partial<GeneratedMap>) => Snapshot;
  /** Items with an aisle answer for this store. */
  answers: number;
  /** A question about the layout the trips can't settle. */
  question?: LayoutQuestion;
  answer: (q: LayoutQuestion, option: number | undefined) => void;
  /** Which arrangement settings apply to this store; backWall names its two ends. */
  layoutHas: { aisles: boolean; produce: boolean; backWall?: [string, string] };
  /** Blocks of shelving made from answers: aisle runs made into a block, and sections. */
  blocks: { ref: string; name: string; dir: 'vertical' | 'horizontal'; group: boolean; shape?: SectionShape }[];
}

type GenKey = 'entrance' | 'aisleOne' | 'produce' | 'backWall';

/** A row of choices for one generated-map setting. Choosing one means the trips won't change it. */
/** The settings block: collapsed under a summary on its own, or open as part of the map settings card. */
function Wrap({ mapOnly, layout, children }: { mapOnly?: boolean; layout: StoreLayout; children: React.ReactNode }) {
  return mapOnly
    ? <section className="card store-settings"><h3>Size, shelf codes and trips</h3>{children}</section>
    : <details className="card store-settings"><summary><b>Store settings</b> <span className="muted small">· {layout.name}, {layout.width} × {layout.height}</span></summary>{children}</details>;
}

function GenChoice({ store, setting, label, options, note, onUndoable }: {
  store: StoreApi;
  onUndoable: (text: string, snapshot: Snapshot) => void;
  setting: GenKey;
  label: string;
  options: [string, string][];
  note: (value: string) => string;
}) {
  const gen = store.gen!;
  const value = (gen[setting] as string | undefined) ?? options[0][0];
  const sure = gen.sure?.includes(setting);
  return (
    <div className="gen-choice">
      <span className="gen-choice-label">{label}{!sure && <span className="muted small"> · guess</span>}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} className={value === v ? 'active' : ''} aria-pressed={value === v}
            onClick={() => onUndoable(note(v), store.setGen({ [setting]: v, sure: [...new Set([...(gen.sure ?? []), setting])] }))}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The collapsible "Store settings" section of the build panel. */
export function StoreSettings({ layout, store, problems, onNewStore, onPickPlace, onUndoable, onLabels, onWalls, onPlaceBlock, mapOnly }: {
  /** Only what's about the map (shelf codes, size, how it learns from trips): the store's own details are on the Stores screen. */
  mapOnly?: boolean;
  layout: StoreLayout;
  store: StoreApi;
  /** Plain-language problems with the layout. */
  problems: string[];
  onNewStore: () => void;
  /** Open a shelf or area for editing. */
  onPickPlace: (placeId: string) => void;
  /** Something changed that can be undone. */
  onUndoable: (text: string, snapshot: Snapshot) => void;
  /** Set up how the store labels its shelves. */
  onLabels?: () => void;
  /** Open the walls screen (what's along each wall). */
  onWalls?: () => void;
  /** Place a block of shelving on the mini-map (next to, in front of or behind another). */
  onPlaceBlock?: (ref: string) => void;
}) {
  return (
    <>
      {problems.length > 0 && (
        <section className="card problems">
          <h3>Check your map</h3>
          <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
      )}
      <Wrap mapOnly={mapOnly} layout={layout}>
        {!mapOnly && (
          <label className="field">
            <span>Store name</span>
            <input value={layout.name} onChange={(e) => store.renameStore(e.target.value)} />
          </label>
        )}
        {onLabels && (
          <div className="field">
            <span>Shelf labels</span>
            <div className="store-actions">
              <span className="muted small" style={{ flex: 1 }}>
                {layout.labels ? `Like “${layout.labels.example}” · ${PAIRINGS.find((p) => p.id === layout.labels!.pairing)?.name.toLowerCase()}` : 'Aisle numbers'}
              </span>
              <button className="btn" onClick={onLabels}>{layout.labels ? 'Change…' : 'Labels like B12…'}</button>
            </div>
          </div>
        )}
        <div className="field-row">
          <NumberField label="Width" value={layout.width} min={10} onChange={(v) => store.resizeStore(v, layout.height)} />
          <NumberField label="Depth" value={layout.height} min={10} onChange={(v) => store.resizeStore(layout.width, v)} />
        </div>
        {!mapOnly && (
          <div className="store-actions">
            <button className="btn" onClick={onNewStore}>New store</button>
            <button className="btn" onClick={store.copyStore}>Copy</button>
            <button className="btn" onClick={store.shareStore}>Share</button>
            <button className="btn danger" onClick={store.deleteStore} disabled={store.layouts.length <= 1}>Delete</button>
            {store.isDemo && (
              <button className="btn" onClick={() => onUndoable('Demo store reset.', store.resetDemo())}>Reset demo</button>
            )}
          </div>
        )}
        <div className="field gen-field">
          <span>Let trips adjust the map</span>
          {store.gen?.enabled ? (
            <>
              <p className="muted small">
                Built from {store.answers} answer{store.answers === 1 ? '' : 's'} and updated as more come in.
                Dashed aisles are guesses no answer has mentioned yet.
              </p>
              {store.question && (
                <LayoutQuestionCard compact question={store.question} onAnswer={(o) => store.answer(store.question!, o)} />
              )}
              {store.layoutHas.aisles && (
                <GenChoice store={store} onUndoable={onUndoable} setting="aisleOne" label="Aisle 1" note={(t) => `Aisle 1 is on the ${t === 'far' ? 'left' : 'right'}.`}
                  options={[['near', 'On the right'], ['far', 'On the left']]} />
              )}
              {store.layoutHas.produce && (
                <GenChoice store={store} onUndoable={onUndoable} setting="produce" label="Produce" note={(t) => `Produce along the ${t === 'far' ? 'left' : 'right'} wall.`}
                  options={[['near', 'Right wall'], ['far', 'Left wall']]} />
              )}
              {store.layoutHas.backWall && (
                <GenChoice store={store} onUndoable={onUndoable} setting="backWall" label="Back wall, left end" note={(t) => `${store.layoutHas.backWall![t === 'reversed' ? 1 : 0]} at the left end of the back wall.`}
                  options={[['usual', store.layoutHas.backWall[0]], ['reversed', store.layoutHas.backWall[1]]]} />
              )}
              <p className="muted small">The back of the store is the top of the map, with the entrance in the middle of the front. Trips teach the map which way round things are; what you pick here stays put.</p>
              {onWalls && (
                <div className="gen-choice">
                  <span className="gen-choice-label">Along the walls</span>
                  <button className="btn" onClick={onWalls}>{store.gen.wallOrder ? 'Change…' : 'Set out…'}</button>
                </div>
              )}
              <div className="store-actions">
                {store.gen.locked.length > 0 && (
                  <button className="btn" onClick={() => onUndoable('Edited parts will be rebuilt from the answers.', store.setGen({ locked: [] }))}>
                    Redo my {store.gen.locked.length} edited part{store.gen.locked.length === 1 ? '' : 's'}
                  </button>
                )}
                <button className="btn" onClick={() => onUndoable('The map won’t change by itself now.', store.setGen({ enabled: false }))}>
                  Stop updating automatically
                </button>
              </div>
              {store.blocks.length > 0 && (
                <div className="field">
                  <span>Blocks of shelving</span>
                  {store.blocks.map((b) => (
                    <div key={b.ref} className="gen-choice">
                      <span className="gen-choice-label">{b.name}</span>
                      <div className="segmented mini-seg" role="group" aria-label={`Which way ${b.name} runs`}>
                        {(['vertical', 'horizontal'] as const).map((o) => (
                          <button key={o} className={b.dir === o ? 'active' : ''} aria-pressed={b.dir === o}
                            onClick={() => onUndoable(`${b.name} ${o === 'vertical' ? 'up and down' : 'side to side'}.`, store.setGen({ directions: { ...store.gen!.directions, [b.ref]: o } }))}>
                            <Icon name={o === 'vertical' ? 'arrow-up-down' : 'arrow-left-right'} />
                          </button>
                        ))}
                      </div>
                      {b.shape && (
                        <div className="segmented mini-seg" role="group" aria-label={`Shape of ${b.name}`}>
                          {(['long', 'short', 'split'] as const).map((sh) => (
                            <button key={sh} className={b.shape === sh ? 'active' : ''} aria-pressed={b.shape === sh}
                              onClick={() => onUndoable(`${b.name}: ${sh === 'long' ? 'long shelves' : sh === 'short' ? 'short shelves' : 'split by a walkway'}.`, store.setGen({ shapes: { ...store.gen!.shapes, [b.ref]: sh } }))}>
                              {sh === 'long' ? 'Long' : sh === 'short' ? 'Short' : 'Split'}
                            </button>
                          ))}
                        </div>
                      )}
                      {onPlaceBlock && <button className="link" onClick={() => onPlaceBlock(b.ref)}>Place…</button>}
                      {b.group && (
                        <button className="link" onClick={() => {
                          const { [b.ref]: _gone, ...placements } = store.gen!.placements ?? {};
                          void _gone;
                          onUndoable(`${b.name} joined back up with the other aisles.`, store.setGen({
                            aisleGroups: (store.gen!.aisleGroups ?? []).filter((g) => `aisles:${g.from}` !== b.ref), placements,
                          }));
                        }}>Join back</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {store.gen.locked.length > 0 && <p className="muted small">Parts you’ve changed ({store.gen.locked.length}) are kept as you left them.</p>}
            </>
          ) : (
            <>
              <p className="muted small">
                {store.answers
                  ? `${store.answers} item${store.answers === 1 ? ' has' : 's have'} an aisle answer here. Build the map from them, and keep it updated as more come in.`
                  : 'Check items off as you shop and say where they were; the map can then build itself.'}
              </p>
              <button className="btn" disabled={!store.answers} onClick={() => onUndoable('Map built from aisle answers.', store.setGen({ enabled: true }))}>
                Build map from aisle answers
              </button>
            </>
          )}
        </div>
        {!mapOnly && (
        <div className="field">
            <span>Shelves and areas <span className="muted">(tap one to edit it)</span></span>
            <div className="chips wrap">
              {layout.places.map((p) => (
                <button key={p.id} className="chip" onClick={() => onPickPlace(p.id)}>{p.label || 'Unnamed'}</button>
              ))}
              {layout.places.length === 0 && <span className="muted small">Nothing yet – check items off as you shop, or use the tools above the map.</span>}
            </div>
          </div>
        )}
      </Wrap>
    </>
  );
}

const SIDE_LABEL: Record<SideKind, { icon: IconName; word: string }> = {
  shelf: { icon: 'rectangle-vertical', word: 'Shelf' },
  wall: { icon: 'square', word: 'Wall' },
  gap: { icon: 'minus', word: 'Gap' },
};

/**
 * The aisle brush: what's on each side, how wide the walkway is, and arrows
 * that paint and step BRUSH_LENGTH squares. Sides are relative to the way
 * you're walking.
 */
export function BrushPanel({ brush, setBrush, dir, onStep, onNudge, canBack, onBack, lastResult, categories, looks, iconOf, nextAisle }: {
  brush: Brush;
  /** Suggested name for a new aisle label ("Aisle 3"). */
  nextAisle: string;
  /** For "stocks" on each side. */
  categories: Category[];
  /** Icons and colours, for the chips. */
  looks: ReadonlyMap<string, { color?: string; icon?: string }>;
  iconOf: (id: string) => string | undefined;
  setBrush: (b: Brush) => void;
  /** The way you're facing (the preview shows the next step this way). */
  dir: Direction;
  onStep: (d: Direction) => void;
  /** Move one square without painting. */
  onNudge: (d: Direction) => void;
  canBack: boolean;
  onBack: () => void;
  lastResult?: string;
}) {
  /** Which side's chips are open ("Stocks: …" button). */
  const [chipsFor, setChipsFor] = useState<'left' | 'right'>();
  const side = (which: 'left' | 'right') => {
    const value = which === 'left' ? brush.leftCategory : brush.rightCategory;
    const cat = categories.find((c) => c.id === value);
    const open = chipsFor === which;
    return (
    <div className="brush-side">
      <span className="muted small">{which === 'left' ? 'Your left' : 'Your right'}</span>
      <div className="segmented mini-seg" role="group" aria-label={`${which} side`}>
        {(['shelf', 'wall', 'gap'] as const).map((k) => (
          <button key={k} className={brush[which] === k ? 'active' : ''} aria-pressed={brush[which] === k} onClick={() => setBrush({ ...brush, [which]: k })}>
            <Icon name={SIDE_LABEL[k].icon} /> {SIDE_LABEL[k].word}
          </button>
        ))}
      </div>
      {brush[which] !== 'gap' && (
        <>
          <button type="button" className="btn brush-stocks" aria-expanded={open} aria-label={`Category the ${which} side stocks`}
            onClick={() => setChipsFor(open ? undefined : which)}>
            <span className="muted small">Stocks:</span> {cat ? <>{iconOf(cat.id)} {cat.name}</> : 'nothing yet'} <Icon name={open ? 'chevron-up' : 'chevron-down'} />
          </button>
          {open && (
            <div className="brush-chips">
              <CategoryChips
                categories={categories}
                looks={looks}
                selected={value ? chipChoices(categories, looks).find((c) => firstCategory(c) === value)?.key : undefined}
                hideEmpty
                onPick={(c) => { setBrush({ ...brush, [which === 'left' ? 'leftCategory' : 'rightCategory']: firstCategory(c) }); setChipsFor(undefined); }}
              />
              {value && <button type="button" className="link" onClick={() => { setBrush({ ...brush, [which === 'left' ? 'leftCategory' : 'rightCategory']: undefined }); setChipsFor(undefined); }}>Stock nothing yet</button>}
            </div>
          )}
        </>
      )}
    </div>
    );
  };
  const arrow = (d: Direction) => (
    <button className={`btn arrow ${d}${d === dir ? ' facing' : ''}`} onClick={() => onStep(d)} aria-label={`Paint and step ${BRUSH_LENGTH} ${d}`}><Icon name={ARROW_ICON[d]} size="1.3rem" /></button>
  );
  return (
    <section className="card brush-panel" aria-label="Aisle brush">
      <div className="chips wrap brush-presets" role="group" aria-label="Presets">
        {BRUSH_PRESETS.map((p) => {
          const on = brush.left === p.left && brush.right === p.right;
          return (
            <button key={p.name} className={on ? 'chip active' : 'chip'} aria-pressed={on} onClick={() => setBrush({ ...brush, left: p.left, right: p.right })}>
              {p.name}
            </button>
          );
        })}
        <button className="chip" onClick={() => setBrush({ ...brush, left: brush.right, right: brush.left })} aria-label="Swap left and right"><Icon name="arrow-left-right" /> Swap</button>
      </div>
      <div className="brush-sides">
        {side('left')}
        {side('right')}
      </div>
      <div className="aisle-name-field">
        <Icon name="tag" />
        <input value={brush.aisleLabel ?? ''} onChange={(e) => setBrush({ ...brush, aisleLabel: e.target.value })}
          placeholder="Aisle name (optional)" aria-label="Aisle name to paint along the walkway" />
        <button className="btn" onClick={() => setBrush({ ...brush, aisleLabel: nextAisle })} title="Next aisle number">{nextAisle}</button>
        {brush.aisleLabel && <button className="icon" onClick={() => setBrush({ ...brush, aisleLabel: '' })} aria-label="Stop naming"><Icon name="x" /></button>}
      </div>
      <label className="lane-field">
        <span>Aisle width</span>
        <span className="stepper">
          <button onClick={() => setBrush({ ...brush, width: Math.max(MIN_AISLE, brush.width - 1) })} aria-label="Narrower aisle"><Icon name="minus" /></button>
          <input type="number" min={MIN_AISLE} max={MAX_AISLE} value={brush.width} aria-label="Aisle width in squares"
            onChange={(e) => setBrush({ ...brush, width: Math.max(MIN_AISLE, Math.min(MAX_AISLE, Number(e.target.value) || MIN_AISLE)) })} />
          <button onClick={() => setBrush({ ...brush, width: Math.min(MAX_AISLE, brush.width + 1) })} aria-label="Wider aisle">+</button>
        </span>
        <span className="muted small">squares</span>
      </label>
      <div className="build-row brush-row">
        <div className="arrows" role="group" aria-label={`Paint and step ${BRUSH_LENGTH} squares`}>
          {arrow('up')}
          {arrow('left')}
          {arrow('right')}
          {arrow('down')}
        </div>
        <div className="brush-tools">
          <button className="btn" disabled={!canBack} onClick={onBack}><Icon name="undo-2" /> Undo step</button>
          <span className="muted small">Move 1 square, no painting:</span>
          <div className="nudges">
            {(['left', 'up', 'down', 'right'] as const).map((d) => (
              <button key={d} className="btn nudge" onClick={() => onNudge(d)} aria-label={`Move 1 square ${d}`}><Icon name={ARROW_ICON[d]} /></button>
            ))}
          </div>
        </div>
      </div>
      {lastResult && <p className="muted small brush-result">{lastResult}</p>}
    </section>
  );
}
