import { describe, expect, it } from 'vitest';
import { anchoredCenter, clientToUser, squaresTraveled, userToClient, type ScreenBox, type UserBox } from './screenGrid';

const align = { x: 'Mid' as const, y: 'Max' as const, meet: 'meet' as const };

/** A tall phone: the store sits on the bottom, with empty space above. */
function letterboxed() {
  const view: UserBox = { x: -0.5, y: -0.5, w: 31, h: 25 };
  const box: ScreenBox = { left: 10, top: 40, width: 375, height: 500 };
  return { view, box };
}

describe('screen to grid', () => {
  it('keeps a corner on that corner when the map is letterboxed on the bottom', () => {
    const { view, box } = letterboxed();
    const screen = userToClient(0, 0, box, view, align);
    // The store is not at the top of a tall box.
    expect(screen.y).toBeGreaterThan(box.top + 100);
    const backOrigin = clientToUser(screen.x, screen.y, box, view, align);
    expect(backOrigin.x).toBeCloseTo(0, 5);
    expect(backOrigin.y).toBeCloseTo(0, 5);
    const far = userToClient(30, 24, box, view, align);
    const back = clientToUser(far.x, far.y, box, view, align);
    expect(back.x).toBeCloseTo(30, 5);
    expect(back.y).toBeCloseTo(24, 5);
  });

  it('reads a few pixels of movement as about one square, not the screen x', () => {
    const { view, box } = letterboxed();
    const origin = userToClient(8, 10, box, view, align);
    const step = userToClient(9, 11, box, view, align);
    const moved = clientToUser(step.x, step.y, box, view, align);
    expect(moved.x).toBeCloseTo(9, 5);
    expect(moved.y).toBeCloseTo(11, 5);
    // The old matrix read a finger near x=150 as grid x=150. This point is on the map, not off it.
    const finger = clientToUser(box.left + 150, origin.y, box, view, align);
    expect(finger.x).toBeGreaterThan(0);
    expect(finger.x).toBeLessThan(20);
  });

  it('keeps a point under the finger when the view is zoomed', () => {
    const box: ScreenBox = { left: 0, top: 0, width: 375, height: 500 };
    const scale = 2;
    const width = 30;
    const height = 24;
    const pad = 0.5;
    const cx = 15;
    const cy = 12;
    const view: UserBox = {
      x: cx - width / scale / 2 - pad,
      y: cy - height / scale / 2 - pad,
      w: width / scale + 2 * pad,
      h: height / scale + 2 * pad,
    };
    const anchor = { x: 10, y: 8 };
    const screen = userToClient(anchor.x, anchor.y, box, view, align);
    const back = clientToUser(screen.x, screen.y, box, view, align);
    expect(back.x).toBeCloseTo(anchor.x, 5);
    expect(back.y).toBeCloseTo(anchor.y, 5);
    const next = anchoredCenter({ anchor, sx: screen.x, sy: screen.y, scale: 3, width, height, box, pad });
    const zoomed: UserBox = {
      x: next.cx - width / 3 / 2 - pad,
      y: next.cy - height / 3 / 2 - pad,
      w: width / 3 + 2 * pad,
      h: height / 3 + 2 * pad,
    };
    const still = clientToUser(screen.x, screen.y, box, zoomed, align);
    expect(still.x).toBeCloseTo(anchor.x, 4);
    expect(still.y).toBeCloseTo(anchor.y, 4);
  });

  it('ignores a twitch under half a square and counts whole squares after that', () => {
    expect(squaresTraveled(0.4)).toBe(0);
    expect(squaresTraveled(-0.4)).toBe(0);
    expect(squaresTraveled(0.6)).toBe(1);
    expect(squaresTraveled(1.4)).toBe(1);
    expect(squaresTraveled(-1.6)).toBe(-2);
  });
});
