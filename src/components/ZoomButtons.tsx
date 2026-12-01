import { MAX_ZOOM } from './useMapZoom';
import { Icon } from './Icon';

/** The + / − / fit buttons over a zoomable map; the same in every editor. The parent is `position: relative`. */
export function ZoomButtons({ scale, onIn, onOut, onFit }: {
  scale: number;
  onIn: () => void;
  onOut: () => void;
  onFit: () => void;
}) {
  return (
    <div className="zoom-buttons" role="group" aria-label="Zoom">
      <button type="button" className="map-tool" onClick={onIn} aria-label="Zoom in" disabled={scale >= MAX_ZOOM}><Icon name="zoom-in" size="1.3rem" /></button>
      <button type="button" className="map-tool" onClick={onOut} aria-label="Zoom out" disabled={scale <= 1}><Icon name="zoom-out" size="1.3rem" /></button>
      <button type="button" className="map-tool" onClick={onFit} aria-label="Show the whole store" disabled={scale <= 1}><Icon name="maximize-2" size="1.3rem" /></button>
    </div>
  );
}
