import * as fs from 'fs/promises';
import { ISimpleStorage, SimpleStorageDataProps } from '../models/simple-storage-props';

const FORBIDDEN_STORAGE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// This class is used by both BE and FE (cookie for SSR).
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
  async saveContent(filePath: string) {
    await fs.writeFile(filePath, JSON.stringify(this.settings));
    this.dirty = false;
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
