import { conflictMessage, cueMessage, type CueStatus } from '../core/cue';
import { Icon } from './Icon';
import { useDismiss } from './Dismiss';

/**
 * The marker on the map for an item that was just placed: a pulsing ring with the item's icon
 * at the spot (the pulse stops once it's kept). It doesn't take taps itself: the map's tap
 * handler decides what a tap means (keep, or move), see `cueTap`.
 */
export function CueMarker({ mark, icon, status }: {
  mark: { x: number; y: number };
  icon?: string;
  status: CueStatus;
}) {
  return (
    <g className={`cue-marker ${status}`} pointerEvents="none" aria-hidden="true">
      <circle className="cue-ring" cx={mark.x} cy={mark.y} r={2.3} />
      <circle className="cue-disc" cx={mark.x} cy={mark.y} r={1.5} />
      {icon
        ? <text x={mark.x} y={mark.y} textAnchor="middle" dominantBaseline="central" fontSize={1.85}>{icon}</text>
        : <circle className="cue-dot" cx={mark.x} cy={mark.y} r={0.7} />}
    </g>
  );
}

/**
 * The small message on the map saying what just happened, with icon buttons for keyboard and
 * screen-reader users: keep it, change it another way (a stand, a wall, where you're standing),
 * and undo. Tapping the map keeps or moves it too.
 */
export function CueCaption({ status, name, label, top, onKeep, onChange, onUndo }: {
  status: CueStatus;
  /** Sit at the top of the map (when the marker is in its lower half), so it never covers the marker. */
  top?: boolean;
  name: string;
  label: string;
  onKeep: () => void;
  /** Opens "Where was it?" for places a tap on the map can't say (a stand, a wall, where you're standing…). */
  onChange: () => void;
  onUndo: () => void;
}) {
  return (
    <div className={`cue-caption ${status}${top ? ' top' : ''}`} role="status">
      <span className="cue-text">{cueMessage({ status, name, label })}</span>
      {status !== 'kept' && (
        <button type="button" className="cue-btn" onClick={onKeep} aria-label={`Keep ${name} at ${label}`} title="Keep it"><Icon name="check" /></button>
      )}
      <button type="button" className="cue-btn" onClick={onChange} aria-label={`Change where ${name} is`} title="Say where it is another way"><Icon name="pencil" /></button>
      <button type="button" className="cue-btn" onClick={onUndo} aria-label={`Undo placing ${name}`} title="Undo"><Icon name="undo-2" /></button>
    </div>
  );
}

/**
 * The question on the map when an item is put in the cart away from where it's saved: the message and two
 * choices. (Tapping the grey marker for the saved place, or the one where you are, answers it too.)
 */
export function ConflictCaption({ name, savedLabel, hereLabel, top, onKeep, onMove, onUndo }: {
  name: string;
  savedLabel: string;
  hereLabel: string;
  top?: boolean;
  onKeep: () => void;
  onMove: () => void;
  onUndo: () => void;
}) {
  useDismiss(onKeep);
  return (
    <div className={`cue-caption question${top ? ' top' : ''}`} role="alertdialog" aria-label={`Is ${name} here?`}>
      <span className="cue-text">{conflictMessage({ name, savedLabel, hereLabel })}</span>
      <div className="cue-choices">
        <button type="button" className="btn" onClick={onKeep}>Keep {savedLabel}</button>
        <button type="button" className="btn primary" onClick={onMove}>It’s here</button>
        <button type="button" className="cue-btn" onClick={onUndo} aria-label={`Undo adding ${name}`} title="Undo"><Icon name="undo-2" /></button>
      </div>
    </div>
  );
}
