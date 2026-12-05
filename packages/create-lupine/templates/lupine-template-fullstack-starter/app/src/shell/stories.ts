import { createMemo, createSignal, storage } from 'lupine.native.core';
import { api } from './api';
import cover from '../../assets/sample.png';

// Sample stories, the same in the app and in the list of the admin pages (web/src/components/home-search-component.tsx).
// A real app gets them from its API (a table, a route such as /api/stories?q=...&category=...).

export interface Story {
  id: number;
  title: string;
  author: string;
  cover: string;
  category: string;
  views: number;
  favorites: number;
}

export const categories = ['all', 'chinese', 'europe', 'asia', 'dimension', 'ancient', 'simple'];

export const stories: Story[] = Array.from({ length: 100 }, (_, i) => ({
  id: i + 1,
  title: `Title ${i + 1}`,
  author: `Author ${i + 1}`,
  cover,
  category: categories[1 + (i % (categories.length - 1))],
  views: 100 + i,
  favorites: 30 + i,
}));

export const findStory = (id: number) => stories.find((s) => s.id === id);

/** by words of the title or the author, and a category ('all': any) */
export const searchStories = (text: string, category: string) => {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return stories.filter((s) => (category === 'all' || s.category === category) && words.every((w) => `${s.title} ${s.author}`.toLowerCase().includes(w)));
};

// The favorites of the user who is signed in, kept on this device (a real app keeps them with its API). On the web it is
// localStorage: the page of the server is without them, the browser fills them in.
const key = () => `favorites:${api.user()?.username || ''}`;
const [version, setVersion] = createSignal(0);
const read = (): number[] => {
  try {
    return JSON.parse(storage.get(key()) || '[]');
  } catch {
    return [];
  }
};
const ids = createMemo(() => (version(), api.user() ? read() : []));

export const favorites = {
  ids,
  has: (id: number) => ids().includes(id),
  stories: createMemo(() => ids().map(findStory).filter((s): s is Story => !!s)),
  toggle: (id: number) => {
    const list = ids();
    storage.set(key(), JSON.stringify(list.includes(id) ? list.filter((x) => x !== id) : [id, ...list]));
    setVersion(version() + 1);
  },
  /** the tests */
  clear: () => {
    storage.set(key(), null);
    setVersion(version() + 1);
  },
};
