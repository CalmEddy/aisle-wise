import { useEffect, useRef } from 'react';
import { Icon } from './Icon';

/**
 * One way out of everything that opens over the app: Escape, a tap outside (sheets), and a visible ✕.
 * Whatever opened last is on top and goes first, so Escape closes one layer at a time. Nothing that
 * pops up asks for an answer before it lets go: closing is always the same as "not now".
 */
const stack: { current: () => void }[] = [];
let listening = false;

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
  const top = stack[stack.length - 1];
  if (!top) return;
  // A text box gives up focus first (its own Escape has already had its turn: it stops the key if it used it).
  e.preventDefault();
  top.current();
}

/** Calls `onClose` on Escape while mounted (and `enabled`), if nothing opened after it. */
export function useDismiss(onClose: (() => void) | undefined, enabled = true) {
  const ref = useRef<() => void>(() => {});
  ref.current = () => onClose?.();
  useEffect(() => {
    if (!enabled || !onClose) return;
    const entry = ref;
    stack.push(entry);
    if (!listening) { window.addEventListener('keydown', onKey); listening = true; }
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      if (!stack.length && listening) { window.removeEventListener('keydown', onKey); listening = false; }
    };
  }, [enabled, !!onClose]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The ✕ at a sheet's top corner. It also makes Escape close the sheet. */
export function SheetClose({ onClose, label = 'Close window' }: { onClose: () => void; label?: string }) {
  useDismiss(onClose);
  return (
    <button type="button" className="sheet-x" aria-label={label} title="Close" onClick={onClose}><Icon name="x" /></button>
  );
}

/** Escape closes this window (for windows whose Cancel / Done button is at the bottom, so no ✕). */
export function EscClose({ onClose }: { onClose: () => void }) {
  useDismiss(onClose);
  return null;
}

/** Closes after `ms` unless `paused` (a notice that has done its job and shouldn't linger over the app). */
export function useAutoDismiss(active: boolean, onClose: () => void, ms = 6000, paused = false) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!active || paused) return;
    const t = window.setTimeout(() => ref.current(), ms);
    return () => window.clearTimeout(t);
  }, [active, paused, ms]);
}
