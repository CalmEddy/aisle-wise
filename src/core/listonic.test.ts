import { describe, expect, it } from 'vitest';
import { parseListonicText } from './listonic';

const live = (t: string) => parseListonicText(t).items;

describe('parseListonicText', () => {
  it('reads plain lines and strips bullets', () => {
    expect(live('Milk\n- Eggs\n• Bread\n1. Butter').map((i) => i.name)).toEqual(['Milk', 'Eggs', 'Bread', 'Butter']);
  });

  it('reads Listonic quantities that follow the name', () => {
    expect(live('- eggnog 2 \n- tostada chips 2.0 \n- pears 1 \n- ketchup  ')).toEqual([
      { name: 'Eggnog', qty: 2 }, { name: 'Tostada chips', qty: 2 }, { name: 'Pears' }, { name: 'Ketchup' },
    ]);
  });

  it('drops prices, stray periods and leading articles', () => {
    expect(live('- sausage links  $1.49  \n- milk. 1 \n- a  spiral ham 1 \n- a small turkey')).toEqual([
      { name: 'Sausage links' }, { name: 'Milk' }, { name: 'Spiral ham' }, { name: 'Small turkey' },
    ]);
  });

  it('keeps parentheses as a note', () => {
    expect(live('- vegetable soup (Not at Aldi) 4 \n- vitality cereal (No Red Berry Available)')).toEqual([
      { name: 'Vegetable soup', qty: 4, note: 'Not at Aldi' },
      { name: 'Vitality cereal', note: 'No Red Berry Available' },
    ]);
  });

  it('also reads comma and dash quantities', () => {
    expect(live('Milk, 2\nEggs - 12 pcs\n3x Apples\nFlour, 1.5 kg')).toEqual([
      { name: 'Milk', qty: 2 }, { name: 'Eggs', qty: 12 }, { name: 'Apples', qty: 3 }, { name: 'Flour', note: '1.5 kg' },
    ]);
  });

  it('splits what is checked off into the history', () => {
    const r = parseListonicText('- wet cat food  \n\n### checked off ###\n- tater tots  \n- eggnog 2 \n- Wet Cat Food');
    expect(r.items).toEqual([{ name: 'Wet cat food' }]);
    expect(r.history).toEqual(['Tater tots', 'Eggnog']);
    expect(r.skipped).toBe(1);
  });

  it('merges repeats, skips headings and links, handles CRLF and [x]', () => {
    const r = parseListonicText('Dairy:\r\n\r\n[x] Milk\r\n☐ Cheese\r\nhttps://listonic.com/abc\r\ncheese\r\nonions\r\nonions');
    expect(r.items.map((i) => i.name)).toEqual(['Cheese', 'Onions']);
    expect(r.history).toEqual(['Milk']);
    expect(r.skipped).toBe(2);
  });
});

import { addToMasterList } from './share';
import { MAIN_LIST } from './types';

describe('addToMasterList', () => {
  it('adds new products only, without touching any list', () => {
    const data = { items: [], products: [{ id: 'p1', name: 'Milk' }], categories: [], layouts: [] };
    const r = addToMasterList(['milk', 'Tater tots', 'Tater tots'], data);
    expect(r.items).toEqual([]);
    expect(r.products.map((p) => p.name)).toEqual(['Milk', 'Tater tots']);
    expect(r.added).toBe(1);
    expect(MAIN_LIST).toBeTruthy();
  });
});
