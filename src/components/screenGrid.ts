/**
 * Screen pixels to map squares, from the root svg's box and viewBox.
 * `getScreenCTM()` disagrees with client coordinates on a percentage-sized
 * svg that letterboxes with `xMidYMax meet`, so a finger can be read as tens
 * of squares. Every draw, resize, tap, and zoom uses this instead.
 */

export const EDITOR_PAD = 0.5;

export interface ScreenBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface UserBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type AlignEdge = 'Min' | 'Mid' | 'Max';

export interface AspectAlign {
  x: AlignEdge;
  y: AlignEdge;
  meet: 'meet' | 'slice' | 'none';
}

/** SVG default is `xMidYMid meet` when the attribute is missing. */
export function parsePreserveAspectRatio(value: string | null | undefined): AspectAlign {
  if (value === 'none') return { x: 'Min', y: 'Min', meet: 'none' };
  const m = /x(Min|Mid|Max)Y(Min|Mid|Max)(?:\s+(meet|slice))?/.exec(value ?? '');
  if (!m) return { x: 'Mid', y: 'Mid', meet: 'meet' };
  return { x: m[1] as AlignEdge, y: m[2] as AlignEdge, meet: (m[3] as 'meet' | 'slice' | undefined) ?? 'meet' };
}

export function readViewBox(svg: SVGSVGElement): UserBox {
  const vb = svg.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
  const raw = svg.getAttribute('viewBox');
  if (raw) {
    const [x, y, w, h] = raw.trim().split(/[\s,]+/).map(Number);
    if (w > 0 && h > 0) return { x, y, w, h };
  }
  const box = svg.getBoundingClientRect();
  return { x: 0, y: 0, w: box.width || 1, h: box.height || 1 };
}

/** The outermost svg. A child element's own matrix drops the viewBox scale. */
export function rootSvg(el: SVGElement): SVGSVGElement {
  return el.ownerSVGElement ?? (el as SVGSVGElement);
}

interface Fit {
  /** User units per pixel. */
  kx: number;
  ky: number;
  /** Pixel offset of the viewBox inside the svg box. */
  ox: number;
  oy: number;
}

function fit(box: ScreenBox, view: UserBox, align: AspectAlign): Fit {
  if (align.meet === 'none' || !box.width || !box.height || !view.w || !view.h) {
    return { kx: view.w / (box.width || 1), ky: view.h / (box.height || 1), ox: 0, oy: 0 };
  }
  const sx = box.width / view.w;
  const sy = box.height / view.h;
  const scale = align.meet === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy);
  const extraX = box.width - view.w * scale;
  const extraY = box.height - view.h * scale;
  const frac = (edge: AlignEdge) => (edge === 'Min' ? 0 : edge === 'Max' ? 1 : 0.5);
  return { kx: 1 / scale, ky: 1 / scale, ox: extraX * frac(align.x), oy: extraY * frac(align.y) };
}

export function clientToUser(clientX: number, clientY: number, box: ScreenBox, view: UserBox, align: AspectAlign): { x: number; y: number } {
  const f = fit(box, view, align);
  return {
    x: view.x + (clientX - box.left - f.ox) * f.kx,
    y: view.y + (clientY - box.top - f.oy) * f.ky,
  };
}

export function userToClient(userX: number, userY: number, box: ScreenBox, view: UserBox, align: AspectAlign): { x: number; y: number } {
  const f = fit(box, view, align);
  return {
    x: box.left + f.ox + (userX - view.x) / (f.kx || 1),
    y: box.top + f.oy + (userY - view.y) / (f.ky || 1),
  };
}

/** Screen position to map squares, using the root svg's box, viewBox, and preserveAspectRatio. */
export function toGrid(el: SVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const svg = rootSvg(el);
  const r = svg.getBoundingClientRect();
  return clientToUser(
    clientX,
    clientY,
    { left: r.left, top: r.top, width: r.width, height: r.height },
    readViewBox(svg),
    parsePreserveAspectRatio(svg.getAttribute('preserveAspectRatio')),
  );
}

/** Pixels per grid square on the root svg (0 when it has no size yet). */
export function pxPerSquare(el: SVGElement): number {
  const svg = rootSvg(el);
  const r = svg.getBoundingClientRect();
  const f = fit(
    { left: r.left, top: r.top, width: r.width, height: r.height },
    readViewBox(svg),
    parsePreserveAspectRatio(svg.getAttribute('preserveAspectRatio')),
  );
  return f.kx > 0 ? 1 / f.kx : 0;
}

/**
 * Whole squares a finger has moved since pointer-down. Under half a square
 * stays put, so a twitch on a large handle does not jump the corner.
 */
export function squaresTraveled(delta: number): number {
  if (Math.abs(delta) < 0.5) return 0;
  return Math.sign(delta) * Math.round(Math.abs(delta));
}

/** User units per pixel for the editor viewBox (store window plus the half-square pad, `xMidYMax meet`). */
export function unitsPerPixel(scale: number, width: number, height: number, boxW: number, boxH: number, pad = EDITOR_PAD): number {
  if (!boxW || !boxH || scale <= 0) return 0;
  const vw = width / scale + 2 * pad;
  const vh = height / scale + 2 * pad;
  return Math.max(vw / boxW, vh / boxH);
}

/**
 * View center that keeps `anchor` under the screen point at `scale`.
 * The editor viewBox is the store window plus `pad` on every side, aligned `xMidYMax meet`.
 */
export function anchoredCenter(opts: {
  anchor: { x: number; y: number };
  sx: number;
  sy: number;
  scale: number;
  width: number;
  height: number;
  box: ScreenBox;
  pad?: number;
}): { cx: number; cy: number } {
  const pad = opts.pad ?? EDITOR_PAD;
  const { anchor, sx, sy, scale, width, height, box } = opts;
  const k = unitsPerPixel(scale, width, height, box.width, box.height, pad);
  const vw = width / scale + 2 * pad;
  const vh = height / scale + 2 * pad;
  const ox = (box.width - vw / (k || 1)) / 2;
  const oy = box.height - vh / (k || 1);
  return {
    cx: anchor.x - (sx - box.left - ox) * k + width / scale / 2 + pad,
    cy: anchor.y - (sy - box.top - oy) * k + height / scale / 2 + pad,
  };
}
