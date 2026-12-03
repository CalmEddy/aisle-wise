import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Rect } from '../core/types';
import { Icon, type IconName } from './Icon';
import { parsePreserveAspectRatio, readViewBox, userToClient } from './screenGrid';

export interface MapAction {
  key: string;
  /** What shows on the button when no icon name is given. */
  icon?: string;
  /** Line icon, drawn the same way as the tool menu. */
  iconName?: IconName;
  /** Full name, for screen readers and tooltips. */
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

/**
 * A small floating bar of controls next to what's selected on the map: one
 * row, above it if there's room, otherwise below, kept inside the visible
 * map. The caller wraps the map in a `position: relative` box and passes the
 * map's <svg> and the selection's rectangle in grid squares.
 */
export function MapTools({ svgRef, anchor, title, rows, viewKey = '', docked }: {
  /** Fixed at the top of the map, clear of the selection and its "+" handles, instead of floating beside it. */
  docked?: boolean;
  svgRef: RefObject<SVGSVGElement>;
  /** Changes when the map is zoomed or panned (so the bar follows). */
  viewKey?: string;
  anchor: Rect;
  /** A few words on what's selected ("Aisle 3", "3 aisles"). */
  title: string;
  rows: MapAction[][];
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>();
  const key = `${anchor.x},${anchor.y},${anchor.w},${anchor.h}`;

  useLayoutEffect(() => {
    const place = () => {
      const svg = svgRef.current;
      const el = bar.current;
      const wrap = el?.offsetParent as HTMLElement | null;
      if (!svg || !el || !wrap) return;
      const mapBox = svg.getBoundingClientRect();
      const view = readViewBox(svg);
      const align = parsePreserveAspectRatio(svg.getAttribute('preserveAspectRatio'));
      const pt = (x: number, y: number) => userToClient(x, y, { left: mapBox.left, top: mapBox.top, width: mapBox.width, height: mapBox.height }, view, align);
      const a = pt(anchor.x, anchor.y);
      const b = pt(anchor.x + anchor.w, anchor.y + anchor.h);
      const box = wrap.getBoundingClientRect();
      const map = svg.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const gap = 6;
      const vis = { left: Math.max(map.left, box.left) + 8, right: Math.min(map.right, box.right) - 4, top: Math.max(map.top, box.top) + 4, bottom: Math.min(map.bottom, box.bottom) - 4 };
      // Above the selection if there's room, else below, else along the top or bottom of the view.
      let top: number;
      if (a.y - h - gap >= vis.top) top = a.y - h - gap;
      else if (b.y + gap + h <= vis.bottom) top = b.y + gap;
      else top = a.y - vis.top > vis.bottom - b.y ? vis.top : vis.bottom - h;
      top -= box.top;
      const centre = (a.x + b.x) / 2;
      const left = Math.max(vis.left, Math.min(vis.right - w, centre - w / 2)) - box.left;
      setPos({ left, top });
    };
    if (docked) return;
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [key, svgRef, rows.length, viewKey]);

  return (
    <div ref={bar} className={`map-tools${docked ? ' docked' : ''}`} role="toolbar" aria-label={`Change ${title}`}
      style={docked ? undefined : pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}>
      {docked && <span className="map-tools-title">{title}</span>}
      {rows.flat().map((a) => (
        <button key={a.key} type="button" className={`map-tool${a.danger ? ' danger' : ''}`} onClick={a.onClick} disabled={a.disabled}
          aria-label={a.label} title={a.label}>
          {a.iconName ? <Icon name={a.iconName} size="1.25rem" /> : a.icon}
        </button>
      ))}
    </div>
  );
}
