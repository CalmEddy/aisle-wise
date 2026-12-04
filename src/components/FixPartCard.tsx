import { DoneButton } from './DoneButton';
import { useState, type ReactNode } from 'react';
import type { Place } from '../core/types';
import { Icon } from './Icon';

/**
 * "Fix this part": tap a shelf or area on the Stores map and fix it with a few
 * labelled buttons, without entering the map editor: turn it, nudge it, say
 * what's on it, or delete it. Every change can be undone from the toast.
 */
export function FixPartCard({ place, assumed, onRotate, onMove, onDelete, onClose, onSections, children }: {
  place: Place;
  /** The map only assumed this part (drawn dashed). */
  assumed: boolean;
  /** Turns it a quarter; false if something is in the way. */
  onRotate: () => boolean;
  /** Moves it one square; false if something is in the way. */
  onMove: (dx: number, dy: number) => boolean;
  onDelete: () => void;
  onClose: () => void;
  /** Opens the Section Editor for this part. */
  onSections?: () => void;
  /** The "What's here?" editor (what's stocked, which side, fridge or freezer). */
  children: ReactNode;
}) {
  const [msg, setMsg] = useState<string>();
  const [stock, setStock] = useState(false);
  const name = place.label || (place.kind === 'shelf' ? 'Shelf' : 'Area');
  const tried = (ok: boolean) => setMsg(ok ? undefined : 'Something is in the way there.');
  const arrow = (label: string, icon: 'arrow-up' | 'arrow-down' | 'arrow-left' | 'arrow-right', dx: number, dy: number) => (
    <button type="button" className={`fix-arrow ${icon}`} aria-label={`Move ${label}`} onClick={() => tried(onMove(dx, dy))}>
      <Icon name={icon} size="1.3rem" />
    </button>
  );
  return (
    <section className="card fix-part" aria-label={`Fix ${name}`}>
      <div className="fix-head mode-bar">
        <h3>Fix “{name}”</h3>
        <DoneButton onClick={onClose} />
      </div>
      {assumed && <p className="muted small">The map only guessed this part. Anything you change here counts as your answer.</p>}
      <div className="fix-tiles">
        <div className="fix-tile">
          <span className="fix-pic" aria-hidden="true">
            <Icon name={place.kind === 'shelf' && place.orientation === 'vertical' ? 'rectangle-vertical' : 'rectangle-horizontal'} size="1.6rem" />
            <Icon name="chevron-right" />
            <Icon name={place.kind === 'shelf' && place.orientation === 'vertical' ? 'rectangle-horizontal' : 'rectangle-vertical'} size="1.6rem" />
          </span>
          <button type="button" className="btn" onClick={() => tried(onRotate())}>Turn it</button>
        </div>
        <div className="fix-tile">
          <span className="fix-pad" role="group" aria-label="Move one square">
            {arrow('up', 'arrow-up', 0, -1)}
            {arrow('left', 'arrow-left', -1, 0)}
            {arrow('right', 'arrow-right', 1, 0)}
            {arrow('down', 'arrow-down', 0, 1)}
          </span>
          <span className="muted small">Move</span>
        </div>
        <div className="fix-tile">
          <span className="fix-pic" aria-hidden="true"><Icon name="tag" size="1.6rem" /></span>
          <button type="button" className="btn" aria-expanded={stock} onClick={() => setStock((s) => !s)}>What’s here?</button>
        </div>
 
        {onSections && (
          <div className="fix-tile">
            <span className="fix-pic" aria-hidden="true"><Icon name="layout-list" size="1.6rem" /></span>
            <button type="button" className="btn" onClick={onSections}>Sections…</button>
          </div>
        )}
        <div className="fix-tile">
          <span className="fix-pic danger" aria-hidden="true"><Icon name="trash-2" size="1.6rem" /></span>
          <button type="button" className="btn danger" onClick={onDelete}>Delete</button>
        </div>
      </div>
      {msg && <p className="muted small" role="status">{msg}</p>}
      {stock && <div className="fix-stock">{children}</div>}
    </section>
  );
}
