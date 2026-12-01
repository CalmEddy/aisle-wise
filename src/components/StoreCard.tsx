import { useEffect, useRef, useState } from 'react';
import type { StoreLayout } from '../core/types';
import { Icon } from './Icon';

/**
 * The store's own details (not its map): name, address, where it is, and notes; and what can be done with the whole
 * store: add another, copy, share, delete. Everything about the map itself is in the map editor.
 */
export function StoreCard({ layout, canDelete, onDetails, onLocation, onNew, onCopy, onShare, onDelete }: {
  layout: StoreLayout;
  /** There is more than one store. */
  canDelete: boolean;
  onDetails: (patch: { name?: string; address?: string; notes?: string }) => void;
  onLocation: (mode: 'here' | 'clear') => void;
  onNew: () => void;
  onCopy: () => void;
  onShare: () => void;
  onDelete: () => void;
}) {
  // Typing is kept here and saved a moment after, and when you leave the box.
  const [draft, setDraft] = useState({ name: layout.name, address: layout.address ?? '', notes: layout.notes ?? '' });
  const dirty = useRef<'name' | 'address' | 'notes'>();
  useEffect(() => { setDraft({ name: layout.name, address: layout.address ?? '', notes: layout.notes ?? '' }); }, [layout.id, layout.name, layout.address, layout.notes]);
  const save = (key: 'name' | 'address' | 'notes', value: string) => {
    dirty.current = undefined;
    if (key === 'name' && !value.trim()) return;
    onDetails({ [key]: value });
  };
  const type = (key: 'name' | 'address' | 'notes', value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    dirty.current = key;
  };
  useEffect(() => {
    const key = dirty.current;
    if (!key) return;
    const t = setTimeout(() => { if (dirty.current === key) save(key, draft[key]); }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  const [sure, setSure] = useState(false);
  const geo = layout.geo;

  return (
    <section className="card store-card" aria-label="Store details">
      <h3>Store details</h3>
      <label className="field">
        <span>Name</span>
        <input value={draft.name} onChange={(e) => type('name', e.target.value)} onBlur={() => save('name', draft.name)} />
      </label>
      <label className="field">
        <span>Address</span>
        <input value={draft.address} placeholder="Street, city" autoComplete="street-address"
          onChange={(e) => type('address', e.target.value)} onBlur={() => save('address', draft.address)} />
      </label>
      <div className="field">
        <span>Location</span>
        <div className="store-geo">
          <span className={geo ? '' : 'muted'}>{geo ? `Saved · ${geo.lat.toFixed(4)}, ${geo.lon.toFixed(4)}` : 'Not saved'}</span>
          <button type="button" className="btn" onClick={() => onLocation('here')}><Icon name="map-pin" /> {geo ? 'Update from here' : 'Use my location'}</button>
          {geo && <button type="button" className="link" onClick={() => onLocation('clear')}>Forget it</button>}
        </div>
        <span className="muted small">Used to pick this store when you walk in. Your phone is asked only when you tap the button.</span>
      </div>
      <label className="field">
        <span>Notes</span>
        <textarea rows={3} value={draft.notes} placeholder="Parking, which door to use, quiet hours…"
          onChange={(e) => type('notes', e.target.value)} onBlur={() => save('notes', draft.notes)} />
        <span className="muted small">Only you see these. They are not sent when you share the store.</span>
      </label>
      <div className="store-actions">
        <button type="button" className="btn" onClick={onNew}><Icon name="plus" /> New store</button>
        <button type="button" className="btn" onClick={onCopy}>Copy</button>
        <button type="button" className="btn" onClick={onShare}><Icon name="share-2" /> Share</button>
        {!sure
          ? <button type="button" className="btn danger" disabled={!canDelete} onClick={() => setSure(true)}>Delete…</button>
          : (
            <span className="store-delete" role="group" aria-label={`Delete ${layout.name}?`}>
              <span className="small">Delete “{layout.name}”?</span>
              <button type="button" className="btn" onClick={() => setSure(false)}>Keep it</button>
              <button type="button" className="btn danger" onClick={() => { setSure(false); onDelete(); }}>Delete</button>
            </span>
          )}
      </div>
      {!canDelete && <p className="muted small">The last store can’t be deleted.</p>}
    </section>
  );
}
