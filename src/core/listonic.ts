import { parseAmount } from './items';
import type { SharedItem } from './share';

/**
 * Importing from Listonic. Listonic has no public API or export file, so the
 * way in is its own Share → Copy text: the list pasted as plain lines. This
 * reads that text (and most other "one item per line" lists) tolerantly.
 */

export interface ListonicParse {
  items: SharedItem[];
  /** Crossed-off lines left out, and repeats within the paste. */
  skipped: number;
}

const BULLET = /^\s*(?:[-*•·▪◦‣–—]|\d+[.)]\s)\s*/;
const BOX_DONE = /^\s*(?:\[[xX✓✔]\]|[☑✅✓✔])\s*/;
const BOX_OPEN = /^\s*(?:\[\s?\]|[☐□⬜])\s*/;
const UNIT_WORDS = /^(?:pcs?|pieces?|x|units?)\.?$/i;

/** "Milk, 2", "Milk - 2 pcs", "Milk; 1.5 l" → "2 Milk", "Milk (1.5 l)". */
function trailingAmount(line: string): string {
  const m = line.match(/^(.+?)\s*(?:,|;|\s[-–—]\s|\t)\s*(\d{1,3}(?:[.,]\d+)?)\s*([a-zA-Z.]{0,12})$/);
  if (!m) return line;
  const [, name, num, unit] = m;
  if (/^\d+$/.test(num) && (!unit || UNIT_WORDS.test(unit))) return `${num} ${name}`;
  return `${name} (${num.replace(',', '.')}${unit ? ` ${unit}` : ''})`;
}

export function parseListonicText(text: string): ListonicParse {
  const items: SharedItem[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    if (BOX_DONE.test(line)) { skipped++; continue; }
    line = line.replace(BOX_OPEN, '').replace(BULLET, '').trim();
    // Section / list headings ("Dairy:") and web links aren't items.
    if (!line || /:$/.test(line) || /^https?:\/\//i.test(line)) continue;
    const { name, qty, note } = parseAmount(trailingAmount(line));
    if (!name || name.length > 80) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) { skipped++; continue; }
    seen.add(key);
    items.push({ name: name.charAt(0).toUpperCase() + name.slice(1), ...(qty && { qty }), ...(note && { note }) });
  }
  return { items, skipped };
}
