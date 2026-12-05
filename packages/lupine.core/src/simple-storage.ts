export type SimpleStorageDataProps = { [key: string]: string };

// Settings and cookies: the server, the browser (for SSR) and native apps.
export interface ISimpleStorage {
  contains(key: string): boolean;
  set(key: string, value: string): void;
  get(key: string, defaultValue: string): string;
  getInt(key: string, defaultValue: number): number;
  getBoolean(key: string, defaultValue: boolean): boolean;
  getJson(key: string, defaultValue: object): object;

  getWithPrefix(prefixKey: string): SimpleStorageDataProps;
}

const FORBIDDEN_STORAGE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class SimpleStorage implements ISimpleStorage {
  private settings: SimpleStorageDataProps = {};
  private dirty: boolean = false;

  constructor(settings: SimpleStorageDataProps) {
    this.setContent(settings || {});
    this.dirty = false;
  }

  private isSafeKey(key: string): boolean {
    return typeof key === 'string' && !FORBIDDEN_STORAGE_KEYS.has(key);
  }

  private hasOwnSetting(key: string): boolean {
    return this.isSafeKey(key) && Object.prototype.hasOwnProperty.call(this.settings, key);
  }

  setContent(settings: SimpleStorageDataProps) {
    const clean: SimpleStorageDataProps = {};
    if (settings && typeof settings === 'object') {
      for (const key of Object.keys(settings)) {
        if (this.isSafeKey(key)) {
          clean[key] = settings[key];
        }
      }
    }
    this.settings = clean;
    this.dirty = true;
  }
  /** a copy of everything, to save it */
  getContent(): SimpleStorageDataProps {
    return { ...this.settings };
  }

  set Dirty(dirty: boolean) {
    this.dirty = dirty;
  }
  get Dirty(): boolean {
    return this.dirty;
  }

  contains(key: string): boolean {
    return this.hasOwnSetting(key);
  }
  size(): number {
    return Object.keys(this.settings).length;
  }
  set(key: string, value: string) {
    if (!this.isSafeKey(key)) {
      return;
    }
    this.dirty = true;
    if (typeof value === 'undefined') {
      delete this.settings[key];
    } else {
      this.settings[key] = value;
    }
  }

  getWithPrefix(prefixKey: string): SimpleStorageDataProps {
    // get all key startswith prefixKey
    const result: SimpleStorageDataProps = {};
    for (const key of Object.keys(this.settings)) {
      if (key.startsWith(prefixKey)) {
        result[key] = this.settings[key];
      }
    }
    return result;
  }

  get(key: string, defaultValue: string): string {
    return this.hasOwnSetting(key) ? this.settings[key] : defaultValue;
  }
  getInt(key: string, defaultValue: number): number {
    if (this.hasOwnSetting(key)) {
      const i = parseInt(this.settings[key]);
      if (!isNaN(i)) {
        return i;
      }
    }
    return defaultValue;
  }
  getBoolean(key: string, defaultValue: boolean): boolean {
    return this.hasOwnSetting(key)
      ? this.settings[key] === '1' || String(this.settings[key]).toLowerCase() === 'true'
      : defaultValue;
  }
  getJson(key: string, defaultValue: object): object {
    if (this.hasOwnSetting(key)) {
      try {
        return JSON.parse(this.settings[key]);
      } catch (error) {}
    }
    return defaultValue;
  }
}
