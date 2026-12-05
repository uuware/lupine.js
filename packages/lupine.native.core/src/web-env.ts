// webEnv('API_BASE_URL', ''): the keys WEB.* (and <app>.WEB.*) of the env file of lupine-build, as webEnv of lupine.web.
// They are public. lupine-native and lupine-build (--env) put them into the bundle; in a browser the web shell adds those
// of the page of the server (#web-env), which can be newer.
declare const __LUPINE_WEB_ENV__: { [key: string]: string } | undefined;

const values: { [key: string]: string } = typeof __LUPINE_WEB_ENV__ === 'object' ? { ...__LUPINE_WEB_ENV__ } : {};
/** for the web shell */
export const addWebEnv = (more: { [key: string]: string }) => void Object.assign(values, more);

export function webEnv(key: string, defaultValue: number): number;
export function webEnv(key: string, defaultValue: string): string;
export function webEnv(key: string, defaultValue: boolean): boolean;
export function webEnv<T extends object>(key: string, defaultValue: T): T;
export function webEnv(key: string, defaultValue: any): any {
  const value = values[key];
  if (value === undefined) return defaultValue;
  if (typeof defaultValue === 'number') return Number.parseInt(value);
  if (typeof defaultValue === 'boolean') return value.toLowerCase() === 'true' || value === '1';
  if (typeof defaultValue === 'object') {
    try {
      return JSON.parse(value);
    } catch {
      return defaultValue;
    }
  }
  return value || defaultValue;
}
