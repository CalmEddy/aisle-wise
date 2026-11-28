import { describe, expect, it } from 'vitest';
import { parseListonicText } from './listonic';

const names = (t: string) => parseListonicText(t).items.map((i) => i.name);

describe('parseListonicText', () => {
  it('reads plain lines and strips bullets', () => {
    expect(names('Milk\n- Eggs\n• Bread\n1. Butter')).toEqual(['Milk', 'Eggs', 'Bread', 'Butter']);
  });
  it('reads quantities in the common shapes', () => {
    const { items } = parseListonicText('Milk, 2\nEggs - 12 pcs\n3x Apples\nFlour, 1.5 kg');
    expect(items).toEqual([
      { name: 'Milk', qty: 2 },
      { name: 'Eggs', qty: 12 },
      { name: 'Apples', qty: 3 },
      { name: 'Flour', note: '1.5 kg' },
    ]);
  });
  it('skips crossed-off, headings, links, blanks and repeats', () => {
    const r = parseListonicText('Dairy:\n\n[x] Milk\n☐ Cheese\nhttps://listonic.com/abc\ncheese');
    expect(r.items.map((i) => i.name)).toEqual(['Cheese']);
    expect(r.skipped).toBe(2);
  });
  it('handles CRLF', () => {
    expect(names('Milk\r\nEggs\r\n')).toEqual(['Milk', 'Eggs']);
  });
});
