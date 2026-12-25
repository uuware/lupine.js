import { CryptoUtils } from './crypto';

// Values that the admin saves (the settings in config.json, the state of the backups, keys of other sites in the CMS)
// are kept encrypted, so that a file or a dump of the database that gets into other hands doesn't show them. The key is
// CRYPTO_KEY of the .env (DEV_CRYPTO_KEY when there is none; without both they are kept as they are). Who has the .env
// too can read them. A new CRYPTO_KEY: the old one in CRYPTO_KEY_OLD (comma separated), until all were saved again.

const MARK = 'enc1:';
const keys = () =>
  [process.env['CRYPTO_KEY'], process.env['DEV_CRYPTO_KEY'], ...(process.env['CRYPTO_KEY_OLD'] || '').split(',')]
    .map((k) => (k || '').trim())
    .filter(Boolean);

export const canSeal = () => keys().length > 0;
export const isSealed = (v: unknown): v is string => typeof v === 'string' && v.startsWith(MARK);

/** a value (anything JSON has) as an encrypted text; as it is without a key */
export const sealValue = (value: unknown): unknown => {
  const key = keys()[0];
  return key && value !== undefined ? MARK + CryptoUtils.encrypt(JSON.stringify(value), key) : value;
};

/** the value of sealValue; one that isn't encrypted as it is; undefined: encrypted with a key that this server doesn't have */
export const openValue = <T = any>(v: unknown): T | undefined => {
  if (!isSealed(v)) return v as T;
  for (const key of keys()) {
    try {
      return JSON.parse(CryptoUtils.decrypt(v.slice(MARK.length), key)) as T;
    } catch {
      // another key
    }
  }
  return undefined;
};

/** the values of a file { name: value } read, and those that can't be read (as they are, to be written back) */
export const openValues = (file: { [name: string]: unknown }) => {
  const values: { [name: string]: any } = {};
  const unreadable: { [name: string]: unknown } = {};
  let plain = false;
  for (const [name, v] of Object.entries(file || {})) {
    const value = openValue(v);
    if (isSealed(v) && value === undefined) unreadable[name] = v;
    else values[name] = value;
    if (!isSealed(v)) plain = true;
  }
  return { values, unreadable, plain };
};
/** what is written: every value encrypted, and those that couldn't be read as they were */
export const sealValues = (values: { [name: string]: unknown }, unreadable: { [name: string]: unknown } = {}) => ({
  ...unreadable,
  ...Object.fromEntries(Object.entries(values).map(([name, v]) => [name, sealValue(v)])),
});
