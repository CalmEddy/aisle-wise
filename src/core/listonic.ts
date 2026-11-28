import { parseAmount } from './items';
import type { SharedItem } from './share';

/**
 * Importing from Listonic. Listonic has no public API or export file, so the
 * way in is its own Share → Copy text: the list pasted as plain lines, e.g.
 *
 *   - head of cabbage 1
 *   - wet cat food
 *
 *   ### checked off ###
 *   - tater tots
 *   - eggnog 2
 *
 * Above the marker is what's still to buy. Below it is what's been bought,
 * which over time is a history of the person's staples.
 */

export interface ListonicParse {
  /** Still to buy. */
  items: SharedItem[];
  /** Checked off in Listonic: names only, for the master list. */
  history: string[];
  /** Repeated lines left out. */
  skipped: number;
}

const BULLET = /^\s*(?:[-*•·▪◦‣–—]|\d+[.)]\s)\s*/;
const BOX_DONE = /^\s*(?:\[[xX✓✔]\]|[☑✅✓✔])\s*/;
const BOX_OPEN = /^\s*(?:\[\s?\]|[☐□⬜])\s*/;
const UNIT_WORDS = /^(?:pcs?|pieces?|x|units?)\.?$/i;
const CHECKED_HEADING = /^#+\s*checked(?:\s|-|_)*off\s*#*$/i;

/** "Milk, 2", "Milk - 2 pcs", "Milk; 1.5 l" → "2 Milk", "Milk (1.5 l)". */
function trailingAmount(line: string): string {
  const m = line.match(/^(.+?)\s*(?:,|;|\s[-–—]\s)\s*(\d{1,3}(?:[.,]\d+)?)\s*([a-zA-Z.]{0,12})$/);
  if (!m) return line;
  const [, name, num, unit] = m;
  if (/^\d+$/.test(num) && (!unit || UNIT_WORDS.test(unit))) return `${num} ${name}`;
  return `${name} (${num.replace(',', '.')}${unit ? ` ${unit}` : ''})`;
}

/** Listonic's own shape: the quantity follows the name after a space ("eggnog 2", "chips 2.0"). */
function spacedQuantity(line: string): { rest: string; qty?: number } {
  const m = line.match(/^(.*\S)\s+(\d{1,2})(?:\.0+)?$/);
  if (!m) return { rest: line };
  const qty = Number(m[2]);
  return { rest: m[1].replace(/[.,;:\s]+$/, ''), ...(qty > 1 && { qty }) };
}

function clean(raw: string): { name: string; qty?: number; note?: string } | null {
  let line = raw.replace(/\s+/g, ' ').trim();
  line = line.replace(/\s*[$£€]\s?\d+(?:[.,]\d{1,2})?$/, '').trim(); // a price
  const sp = spacedQuantity(trailingAmount(line));
  const { name, qty, note } = parseAmount(sp.rest);
  const tidy = name.replace(/^(?:an?)\s+/i, '').replace(/[.,;:\s]+$/, '').trim();
  if (!tidy || tidy.length > 80) return null;
  const q = sp.qty ?? qty;
  return { name: tidy.charAt(0).toUpperCase() + tidy.slice(1), ...(q && { qty: q }), ...(note && { note }) };
}

export function parseListonicText(text: string): ListonicParse {
  const items: SharedItem[] = [];
  const history: string[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  let checked = false;
  const lines: { text: string; checked: boolean }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (CHECKED_HEADING.test(line)) { checked = true; continue; }
    if (/^#/.test(line)) continue; // some other heading
    lines.push({ text: line, checked });
  }
  // Still-to-buy first, so an item on both sides counts as to-buy.
  for (const pass of [false, true]) {
    for (const l of lines) {
      let line = l.text;
      const done = l.checked || BOX_DONE.test(line);
      if (done !== pass) continue;
      line = line.replace(BOX_DONE, '').replace(BOX_OPEN, '').replace(BULLET, '').trim();
      // Section headings ("Dairy:") and web links aren't items.
      if (!line || /:$/.test(line) || /^https?:\/\//i.test(line)) continue;
      const item = clean(line);
      if (!item) continue;
      const key = item.name.toLowerCase();
      if (seen.has(key)) { skipped++; continue; }
      seen.add(key);
      if (pass) history.push(item.name);
      else items.push(item);
    }
  }
  return { items, history, skipped };
}
