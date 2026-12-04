import { Icon } from './Icon';

/**
 * How every editing mode is left: "Done", top right of the mode's bar (which is tinted: see `.mode-bar`). Windows and sheets
 * that only show something close with a ✕ instead (see `SheetClose`). Same button, same place, so "Done" always means
 * "you are in the middle of editing, and it is saved as you go".
 */
export function DoneButton({ onClick, label = 'Done', disabled }: { onClick: () => void; label?: string; disabled?: boolean }) {
  return (
    <button type="button" className="btn primary done-btn" onClick={onClick} disabled={disabled} title="Finish editing">
      <Icon name="check" /> {label}
    </button>
  );
}
