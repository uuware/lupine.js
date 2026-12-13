import { createSignal, storage } from 'lupine.native.core';
import { product, unitPrice } from '../shop.config';

// The cart: what was picked, kept on the device until the order is sent.

export interface CartLine {
  product: string;
  /** an index for each spec of the product */
  choices: number[];
  qty: number;
}

const read = (): CartLine[] => {
  try {
    const list = JSON.parse(storage.get('cart') || '[]');
    // products that are no longer in shop.config.ts go away
    return Array.isArray(list) ? list.filter((l) => product(l.product) && l.qty > 0) : [];
  } catch {
    return [];
  }
};

const [lines, setLines] = createSignal<CartLine[]>(read());
const keep = (next: CartLine[]) => {
  setLines(next);
  storage.set('cart', next.length ? JSON.stringify(next) : null);
};
const same = (a: CartLine, id: string, choices: number[]) => a.product === id && a.choices.join() === choices.join();

/** the price of a line, all of it */
export const lineTotal = (l: CartLine) => unitPrice(product(l.product)!, l.choices) * l.qty;

export const cart = {
  lines,
  count: () => lines().reduce((n, l) => n + l.qty, 0),
  total: () => lines().reduce((sum, l) => sum + lineTotal(l), 0),
  /** how many of a product (all its options) */
  countOf: (id: string) => lines().reduce((n, l) => (l.product === id ? n + l.qty : n), 0),
  add: (id: string, choices: number[], qty = 1) => {
    const list = lines();
    keep(list.some((l) => same(l, id, choices)) ? list.map((l) => (same(l, id, choices) ? { ...l, qty: l.qty + qty } : l)) : [...list, { product: id, choices, qty }]);
  },
  /** 0 takes the line away */
  setQty: (line: CartLine, qty: number) => keep(qty > 0 ? lines().map((l) => (l === line ? { ...l, qty } : l)) : lines().filter((l) => l !== line)),
  clear: () => keep([]),
};
