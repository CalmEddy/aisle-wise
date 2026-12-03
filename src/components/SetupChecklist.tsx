import type { Step, StepId } from '../core/checklist';

const ACTION: Record<StepId, string> = {
  door: 'Door',
  aisles: 'Aisle brush',
  numbers: 'Number them',
  stocked: 'Sections',
};

/**
 * The four things a new store needs: door, aisles drawn, aisles numbered, shelves stocked. Each is ticked off as it
 * is done; one that isn't can be pointed at on the map ("Show me") or done from here.
 */
export function SetupChecklist({ steps, onShow, onAct }: {
  steps: Step[];
  /** Point at what is missing on the map. */
  onShow: (step: Step) => void;
  /** Do the step (or start it). */
  onAct: (step: Step) => void;
}) {
  const done = steps.filter((s) => s.done).length;
  return (
    <section className="card setup-checklist" aria-label="Set up your store">
      <h3>Set up your store <span className="muted small">· {done} of {steps.length}</span></h3>
      <ol className="checklist">
        {steps.map((s) => (
          <li key={s.id} className={`${s.done ? 'is-done' : ''}${s.blocked ? ' blocked' : ''}`}>
            <span className="check" role="img" aria-label={s.done ? 'Done' : 'Not done'}>{s.done ? '✓' : ''}</span>
            {!s.done && !s.blocked ? (
              <button type="button" className="what" onClick={() => onAct(s)}>
                <b>{s.label}</b>
                <span className="muted small">{s.text}</span>
              </button>
            ) : (
              <div className="what">
                <b>{s.label}</b>
                <span className="muted small">{s.text}</span>
              </div>
            )}
            {!s.done && !s.blocked && (
              <div className="acts">
                {s.show && <button type="button" className="btn" onClick={() => onShow(s)}>Show me</button>}
                <button type="button" className="btn primary" onClick={() => onAct(s)}>{ACTION[s.id]}</button>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
