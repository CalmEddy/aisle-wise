import { useMemo, useState } from 'react';
import { DEFAULT_TEMPLATE_ID, FEATURED_TEMPLATE_IDS, STORE_TEMPLATES, templateById } from '../data/storeTemplates';
import { storeFromTemplate, type FromTemplateOpts } from '../core/templates';
import { NumberField } from './PlacePanel';
import { StoreMap } from './StoreMap';
import { EscClose } from './Dismiss';

const FEATURED = new Set<string>(FEATURED_TEMPLATE_IDS);

/** What a new store starts as: map gallery first; the rarer layouts under More. */
export function TemplatePicker({ name: initialName, hasList, onCreate, onBack, onClose }: {
  /** What the store is called to start with (editable here). */
  name: string;
  /** Whether there's anything on a shopping list: then the shelves start empty, to be stocked from it. */
  hasList?: boolean;
  onCreate: (name: string, templateId: string, aisles?: number, opts?: FromTemplateOpts) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const [templateId, setTemplateId] = useState(DEFAULT_TEMPLATE_ID);
  const [aisles, setAisles] = useState<number>();
  const [name, setName] = useState(initialName);
  const [more, setMore] = useState(false);
  /** Whether the shelves start empty (you say what goes where) instead of with the layout's guesses. */
  const [blank, setBlank] = useState(!!hasList);
  const t = templateById(templateId);
  const count = aisles ?? t?.aisles;
  const preview = useMemo(
    () => storeFromTemplate('Preview', templateId, count || undefined),
    [templateId, count],
  );
  const featuredPreviews = useMemo(() => {
    const map = new Map<string, ReturnType<typeof storeFromTemplate>>();
    for (const x of STORE_TEMPLATES.filter((s) => FEATURED.has(s.id))) {
      map.set(x.id, storeFromTemplate('Preview', x.id, x.aisles || undefined));
    }
    return map;
  }, []);
  const featured = STORE_TEMPLATES.filter((x) => FEATURED.has(x.id));
  const extra = STORE_TEMPLATES.filter((x) => !FEATURED.has(x.id));
  const pick = (id: string) => { setTemplateId(id); setAisles(undefined); };

  const card = (x: { id: string; name: string; icon: string; aisles: number }, map: ReturnType<typeof storeFromTemplate> | undefined) => {
    const selected = templateId === x.id;
    const layout = selected ? preview : (map ?? storeFromTemplate('Preview', x.id, x.aisles || undefined));
    return (
      <button
        key={x.id}
        type="button"
        role="radio"
        aria-checked={selected}
        className={`template-card${selected ? ' active' : ''}`}
        onClick={() => pick(x.id)}
      >
        <div className="template-card-map" aria-hidden={selected ? undefined : true} {...(selected ? { 'aria-label': 'Preview' } : {})}>
          <StoreMap layout={layout} />
        </div>
        <span className="template-card-label">
          <span aria-hidden="true">{x.icon} </span>{x.name}
          {x.aisles > 0 && selected && <span className="muted small"> · {count} aisles</span>}
        </span>
      </button>
    );
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet store-sheet template-gallery" role="dialog" aria-label="Start the map" onClick={(e) => e.stopPropagation()}>
        <EscClose onClose={onClose} />
        <h2>Add your store</h2>
        <input
          className="store-name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Store name, e.g. Kroger Main St"
          aria-label="New store name"
        />
        <p className="muted small">Tap the map that looks most like it. Not sure? The typical supermarket is a fine start. Dashed parts are guesses until you say where things are.</p>
        <div className="template-gallery-grid" role="radiogroup" aria-label="Kind of store">
          {featured.map((x) => card(x, featuredPreviews.get(x.id)))}
          {more && extra.map((x) => card(x, undefined))}
        </div>
        {!more && (
          <button type="button" className="link" onClick={() => setMore(true)}>More layouts…</button>
        )}
        <p className="small">{t?.description}</p>
        <div className="template-gallery-grid" role="radiogroup" aria-label="How the shelves start">
          {[
            { on: true, label: 'Empty shelves', text: hasList ? 'You place the kinds of things on your lists.' : 'You place the most common kinds.' },
            { on: false, label: 'Typical aisles', text: 'A guess at what goes where, shown dashed.' },
          ].map((x) => (
            <button key={x.label} type="button" role="radio" aria-checked={blank === x.on} className={`template-card${blank === x.on ? ' active' : ''}`} onClick={() => setBlank(x.on)}>
              <span className="template-card-label">{x.label}<span className="muted small"> · {x.text}</span></span>
            </button>
          ))}
        </div>
        {t && t.aisles > 0 && (
          <details className="template-adjust">
            <summary>Adjust</summary>
            <NumberField label="Aisles" value={count!} min={t.aisleRange[0]} max={t.aisleRange[1]} onChange={setAisles} />
          </details>
        )}
        <div className="dialog-foot">
          {onBack ? <button className="btn" onClick={onBack}>Back</button> : <button className="btn" onClick={onClose}>Cancel</button>}
          <button
            className="btn primary"
            onClick={() => {
              onCreate(name.trim() || 'New store', templateId, t && t.aisles > 0 ? count : undefined, blank ? { blank: true } : undefined);
              onClose();
            }}
          >
            {templateId === DEFAULT_TEMPLATE_ID ? 'Create typical store' : 'Create store'}
          </button>
        </div>
      </div>
    </div>
  );
}
