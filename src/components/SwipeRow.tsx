import { useRef, useState, type ReactNode } from 'react';
import { markSwipeHintSeen } from '../swipeHint';
import { SWIPE_REVEAL, SWIPE_TRIGGER, swipeDirection, swipeRelease } from '../core/items';

/**
 * A list row you can swipe: right to run `onSwipeRight` (shown underneath as
 * `rightLabel`), left to reveal `leftActions` buttons. Up/down movement is
 * left to the page so scrolling still works. A tap that ends a swipe doesn't
 * reach the row's own buttons.
 */
const HOLD_MS = 450;

export function SwipeRow({ children, onSwipeRight, rightLabel, leftActions, disabled, hint, hold, onLongPress }: {
  children: ReactNode;
  onSwipeRight?: () => void;
  rightLabel: ReactNode;
  /** Buttons revealed by swiping left. Each should close the row (it re-renders closed after acting). */
  leftActions: (close: () => void) => ReactNode;
  disabled?: boolean;
  /** Play the one-time nudge that shows the row can be swiped. */
  hint?: boolean;
  /**
   * A still finger for a moment starts a drag (drop the row on the map).
   * A move before that is still a swipe or a scroll.
   */
  /** Pressing and holding without moving opens the row's options (before any drag starts). */
  onLongPress?: () => void;
  hold?: {
    onStart: (p: { x: number; y: number }) => void;
    onMove: (p: { x: number; y: number }) => void;
    onEnd: (p: { x: number; y: number }) => void;
    onCancel: () => void;
  };
}) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; mode: 'undecided' | 'swipe' | 'scroll' | 'hold' } | null>(null);
  const swallowClick = useRef(false);
  const holdTimer = useRef<number>();
  const topRef = useRef<HTMLDivElement>(null);
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const longRef = useRef(onLongPress);
  longRef.current = onLongPress;
  const clearHold = () => { if (holdTimer.current) window.clearTimeout(holdTimer.current); holdTimer.current = undefined; };
  const base = revealed ? -SWIPE_REVEAL : 0;
  const close = () => { setRevealed(false); setOffset(0); };
  /** Ignore the click that the same release fires straight after a swipe. */
  const swallowNextClick = () => {
    swallowClick.current = true;
    setTimeout(() => { swallowClick.current = false; }, 0);
  };

  return (
    <div className={`swipe${dragging ? ' dragging' : ''}${revealed ? ' revealed' : ''}`}>
      <div className="swipe-under" aria-hidden={!revealed && offset === 0}>
        <span className={`swipe-right${offset > 0 ? ' show' : ''}${offset >= SWIPE_TRIGGER ? ' armed' : ''}`}>{rightLabel}</span>
        <span className="swipe-left">{leftActions(close)}</span>
      </div>
      <div
        ref={topRef}
        className={`swipe-top${hint && !dragging && offset === 0 && !revealed ? ' swipe-hint' : ''}`}
        onAnimationEnd={() => markSwipeHintSeen()}
        onContextMenu={(e) => { if (holdRef.current || longRef.current) e.preventDefault(); }}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => {
          if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
          if (hint) markSwipeHintSeen();
          clearHold();
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mode: 'undecided' };
          const target = e.target as Element | null;
          if ((holdRef.current || longRef.current) && !target?.closest('button:not(.name-edit), input, a, .stepper')) {
            const id = e.pointerId;
            holdTimer.current = window.setTimeout(() => {
              const s = start.current;
              if (!s || s.id !== id || s.mode !== 'undecided') return;
              s.mode = 'hold';
              topRef.current?.setPointerCapture(id);
              swallowNextClick();
              if (holdRef.current) holdRef.current.onStart({ x: s.x, y: s.y });
              else { start.current = null; longRef.current?.(); }
            }, HOLD_MS);
          }
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s || s.id !== e.pointerId) return;
          if (s.mode === 'hold') {
            holdRef.current?.onMove({ x: e.clientX, y: e.clientY });
            return;
          }
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (s.mode === 'undecided') {
            s.mode = swipeDirection(dx, dy);
            if (s.mode === 'scroll') { clearHold(); start.current = null; return; }
            if (s.mode !== 'swipe') return;
            clearHold();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
          }
          // Only add-to-list goes right, and only the buttons' width goes left.
          setOffset(Math.max(-SWIPE_REVEAL - 24, Math.min(onSwipeRight ? 140 : 0, base + dx)));
        }}
        onPointerUp={(e) => {
          clearHold();
          const s = start.current;
          start.current = null;
          if (s?.mode === 'hold') {
            if (longRef.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 10) {
              holdRef.current?.onCancel();
              longRef.current();
            } else holdRef.current?.onEnd({ x: e.clientX, y: e.clientY });
            return;
          }
          if (!s || s.mode !== 'swipe') {
            if (revealed && s) { swallowNextClick(); close(); }
            return;
          }
          swallowNextClick();
          setDragging(false);
          const what = swipeRelease(offset);
          if (what === 'right' && onSwipeRight) {
            onSwipeRight();
            close();
          } else if (what === 'reveal') {
            setRevealed(true);
            setOffset(-SWIPE_REVEAL);
          } else close();
        }}
        onPointerCancel={() => {
          clearHold();
          if (start.current?.mode === 'hold') holdRef.current?.onCancel();
          start.current = null;
          setDragging(false);
          setOffset(base);
        }}
        onClickCapture={(e) => {
          if (!swallowClick.current) return;
          swallowClick.current = false;
          e.stopPropagation();
          e.preventDefault();
        }}
      >
        {children}
      </div>
    </div>
  );
}
