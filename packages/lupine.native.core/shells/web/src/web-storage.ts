// webStorage.read of lupine.native.core/src/web-storage.ts in a browser (src/web-parts.web.ts).
import { addDefaults } from './services';

export const addWebStorage = () =>
  addDefaults({ 'webStorage.read': () => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([key]) => !key.startsWith('lupine.')))) });
