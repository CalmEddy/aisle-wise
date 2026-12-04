/**
 * Keeps the phone from scrolling the page while a finger is dragging something.
 *
 * A touch that starts a drag (an item off the list, a shelf's handle, a section) is also, to the browser, the start of
 * a scroll: it takes the gesture over, sends `pointercancel` and the drag dies. `touch-action: none` only helps when it
 * is already on the element at the moment of touch, and many drags are only *recognised* later (after a hold, or once
 * something is selected). So drags also take a scroll lock for as long as their finger is down: while any lock is
 * held a (non-passive) `touchmove` listener cancels the browser's pan. Locks end with the pointer, whatever the drag
 * code does, and all of them end when the last finger lifts, so a lock can never outlive the touch.
 *
 * Anything that calls `setPointerCapture` takes the lock automatically (see `installTouchGuard`); drags that follow
 * the pointer on the window instead call `lockScroll` themselves.
 */

const held = new Set<symbol>();
let installed = false;

/** Takes a scroll lock; call the result to let go (more than once is fine). */
export function lockScroll(): () => void {
  const token = Symbol('scroll-lock');
  held.add(token);
  return () => { held.delete(token); };
}

/** Locks scrolling until the pointer's touch ends (up or cancel). */
export function lockScrollWhilePointerDown(pointerId: number): void {
  const release = lockScroll();
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    release();
  };
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
}

/** Whether a scroll lock is held (for tests). */
export const scrollLocked = () => held.size > 0;

/** Once, at startup. */
export function installTouchGuard(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('touchmove', (e) => { if (held.size > 0 && e.cancelable) e.preventDefault(); }, { passive: false });
  // However it was taken, no finger down means no lock.
  const noFingers = (e: TouchEvent) => { if (e.touches.length === 0) held.clear(); };
  document.addEventListener('touchend', noFingers, true);
  document.addEventListener('touchcancel', noFingers, true);
  // Capturing a pointer is how this app starts a drag: hold the scroll still until the capture ends.
  const capture = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (this: Element, pointerId: number) {
    capture.call(this, pointerId);
    lockScrollWhilePointerDown(pointerId);
  };
}
