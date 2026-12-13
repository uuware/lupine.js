// The shop: change this file and the app is another shop (a café, a restaurant, a hair salon, a gym, a clinic ...).
// The server (api/) reads it too, so the prices of an order are those of this file, whatever the app sends.
//
// A text is one string, or one per language: { en: 'Latte', zh: '拿铁' } (zh is shown for zh-CN, en otherwise).
// Prices are in cents (1800 = 18.00). A picture is an emoji on a colored tile, or `image`: the url of a picture.

export type Text = string | { en: string; zh?: string };

export interface Choice {
  name: Text;
  /** added to the price of the product */
  price?: number;
}
export interface Spec {
  id: string;
  name: Text;
  options: Choice[];
  /** the first option, unless another one */
  initial?: number;
}
export interface Product {
  id: string;
  category: string;
  name: Text;
  description?: Text;
  price: number;
  emoji?: string;
  image?: string;
  /** shown on the home page */
  popular?: boolean;
  /** not available today */
  soldOut?: boolean;
  specs?: string[];
}
export interface Service {
  id: string;
  name: Text;
  description?: Text;
  minutes: number;
  price: number;
  emoji?: string;
}
export interface Coupon {
  id: string;
  name: Text;
  /** the order must be at least this much */
  min: number;
  /** cents off */
  off: number;
}

export const shop = {
  name: { en: 'Lupine Coffee', zh: '露平咖啡' } as Text,
  slogan: { en: 'Coffee, tea and a little bakery', zh: '咖啡、茶和一点烘焙' } as Text,
  /** the main color of the app; the rest of the theme follows it */
  color: '#b45309',
  currency: '¥',
  notice: { en: 'New: the autumn menu. Members get 1 point for each 1.00.', zh: '秋季新品上市，会员每消费 1 元得 1 积分。' } as Text,

  store: {
    address: { en: '88 Garden Road, Lake District', zh: '湖滨区花园路 88 号' } as Text,
    phone: '+86 21 5555 0188',
    /** where the map opens */
    latitude: 31.2304,
    longitude: 121.4737,
    /** 0 = Sunday; from and to: 'HH:MM' */
    hours: [
      { days: [1, 2, 3, 4, 5], from: '07:30', to: '20:00' },
      { days: [0, 6], from: '09:00', to: '21:00' },
    ],
  },

  /** how an order is taken: at a table, or to take away (an empty list: no choice) */
  orderKinds: [
    { id: 'here', name: { en: 'For here', zh: '堂食' } as Text },
    { id: 'away', name: { en: 'To go', zh: '外带' } as Text },
  ],
  /** the customer pays in the shop; set `pay` (app/src/shell/pay.ts) for payments in the app */
  payInShop: true,

  categories: [
    { id: 'coffee', name: { en: 'Coffee', zh: '咖啡' } as Text, emoji: '☕' },
    { id: 'tea', name: { en: 'Tea', zh: '茶饮' } as Text, emoji: '🍵' },
    { id: 'bakery', name: { en: 'Bakery', zh: '烘焙' } as Text, emoji: '🥐' },
    { id: 'beans', name: { en: 'Beans', zh: '咖啡豆' } as Text, emoji: '🫘' },
  ],

  specs: [
    {
      id: 'size',
      name: { en: 'Size', zh: '杯型' },
      options: [{ name: { en: 'Regular', zh: '中杯' } }, { name: { en: 'Large', zh: '大杯' }, price: 300 }],
    },
    {
      id: 'temp',
      name: { en: 'Temperature', zh: '温度' },
      options: [{ name: { en: 'Hot', zh: '热' } }, { name: { en: 'Iced', zh: '冰' } }],
    },
    {
      id: 'milk',
      name: { en: 'Milk', zh: '奶' },
      options: [{ name: { en: 'Whole milk', zh: '全脂奶' } }, { name: { en: 'Oat milk', zh: '燕麦奶' }, price: 400 }],
    },
    {
      id: 'sugar',
      name: { en: 'Sugar', zh: '糖度' },
      options: [{ name: { en: 'No sugar', zh: '无糖' } }, { name: { en: 'Less', zh: '少糖' } }, { name: { en: 'Regular', zh: '标准糖' } }],
      initial: 1,
    },
    {
      id: 'grind',
      name: { en: 'Grind', zh: '研磨' },
      options: [{ name: { en: 'Whole beans', zh: '不研磨' } }, { name: { en: 'For a filter', zh: '手冲粗细' } }, { name: { en: 'For espresso', zh: '意式细粉' } }],
    },
  ] as Spec[],

  products: [
    { id: 'latte', category: 'coffee', name: { en: 'Latte', zh: '拿铁' }, description: { en: 'Espresso and steamed milk', zh: '浓缩咖啡加蒸奶' }, price: 2800, emoji: '☕', popular: true, specs: ['size', 'temp', 'milk'] },
    { id: 'americano', category: 'coffee', name: { en: 'Americano', zh: '美式' }, description: { en: 'Espresso and water', zh: '浓缩咖啡加水' }, price: 2200, emoji: '☕', specs: ['size', 'temp'] },
    { id: 'flatwhite', category: 'coffee', name: { en: 'Flat white', zh: '澳白' }, price: 3000, emoji: '☕', popular: true, specs: ['milk'] },
    { id: 'mocha', category: 'coffee', name: { en: 'Mocha', zh: '摩卡' }, description: { en: 'With dark chocolate', zh: '加黑巧克力' }, price: 3200, emoji: '🍫', specs: ['size', 'temp', 'milk', 'sugar'] },
    { id: 'matcha', category: 'tea', name: { en: 'Matcha latte', zh: '抹茶拿铁' }, price: 3000, emoji: '🍵', popular: true, specs: ['size', 'temp', 'milk', 'sugar'] },
    { id: 'oolong', category: 'tea', name: { en: 'Peach oolong', zh: '蜜桃乌龙' }, price: 2600, emoji: '🍑', specs: ['size', 'sugar'] },
    { id: 'lemon', category: 'tea', name: { en: 'Lemon black tea', zh: '柠檬红茶' }, price: 2200, emoji: '🍋', specs: ['size', 'sugar'], soldOut: true },
    { id: 'croissant', category: 'bakery', name: { en: 'Butter croissant', zh: '黄油可颂' }, price: 1600, emoji: '🥐', popular: true },
    { id: 'muffin', category: 'bakery', name: { en: 'Blueberry muffin', zh: '蓝莓玛芬' }, price: 1800, emoji: '🧁' },
    { id: 'cookie', category: 'bakery', name: { en: 'Chocolate cookie', zh: '巧克力曲奇' }, price: 1200, emoji: '🍪' },
    { id: 'house', category: 'beans', name: { en: 'House blend, 250 g', zh: '招牌拼配豆 250 克' }, description: { en: 'Chocolate, nuts, caramel', zh: '巧克力、坚果、焦糖' }, price: 8800, emoji: '🫘', specs: ['grind'] },
  ] as Product[],

  /** what can be booked; an empty list: no bookings (the tab goes away) */
  services: [
    { id: 'tasting', name: { en: 'Coffee tasting', zh: '咖啡品鉴' }, description: { en: 'Three coffees, with the barista', zh: '和咖啡师一起品三款咖啡' }, minutes: 45, price: 6800, emoji: '☕' },
    { id: 'latteart', name: { en: 'Latte art class', zh: '拉花课' }, description: { en: 'Learn a heart and a rosetta', zh: '学会心形和树叶' }, minutes: 90, price: 12800, emoji: '🎨' },
    { id: 'table', name: { en: 'A table for a group', zh: '团体订座' }, description: { en: '6 to 10 people', zh: '6 到 10 人' }, minutes: 120, price: 0, emoji: '🪑' },
  ] as Service[],
  booking: {
    /** how many days ahead, from today */
    days: 7,
    /** the times of the day that can be booked */
    times: ['10:00', '11:00', '14:00', '15:00', '16:00', '17:00'],
    /** bookings at the same time (all services) */
    perTime: 2,
  },

  member: {
    /** points for each 1.00 */
    pointsPerUnit: 1,
    levels: [
      { points: 0, name: { en: 'Member', zh: '会员' } as Text },
      { points: 200, name: { en: 'Silver', zh: '银卡' } as Text },
      { points: 1000, name: { en: 'Gold', zh: '金卡' } as Text },
    ],
  },
  /** every member has these; each one once */
  coupons: [
    { id: 'welcome', name: { en: '5.00 off, from 30.00', zh: '满 30 减 5' }, min: 3000, off: 500 },
    { id: 'pair', name: { en: '12.00 off, from 60.00', zh: '满 60 减 12' }, min: 6000, off: 1200 },
  ] as Coupon[],
};

export const product = (id: string) => shop.products.find((p) => p.id === id);
export const spec = (id: string) => shop.specs.find((s) => s.id === id);
export const service = (id: string) => shop.services.find((s) => s.id === id);
export const coupon = (id: string) => shop.coupons.find((c) => c.id === id);

/** the price of one product with these options (an index for each of its specs) */
export const unitPrice = (p: Product, choices: number[]) =>
  p.price + (p.specs || []).reduce((sum, id, i) => sum + (spec(id)?.options[choices[i] ?? 0]?.price || 0), 0);

/** the points of an amount (cents) */
export const pointsOf = (cents: number) => Math.floor((cents / 100) * shop.member.pointsPerUnit);
