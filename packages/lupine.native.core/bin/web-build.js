// What a bundle of a lupine.native app needs, for lupine-native (bundle.js) and lupine-build (lupine.api), which
// require it as 'lupine.native.core/build': the file loaders, the order of the files of the platforms, the constants.
const fs = require('fs');
const path = require('path');

// files that the app imports: asset:/name on native, an address on the web
const loaders = Object.fromEntries([
  ...['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp3', '.m4a', '.aac', '.ogg', '.wav', '.mp4', '.ttf', '.otf', '.wasm', '.bin', '.onnx', '.lcp'].map((e) => [e, 'file']),
  // texts: .html and .md as lupine-build's markdown (markdownEntryPoints) makes them, for lupine.press/native
  ...['.svg', '.txt', '.vjs', '.html', '.md'].map((e) => [e, 'text']),
]);

const natives = ['android', 'ios', 'macos', 'windows', 'harmony', 'weapp', 'douyin', 'minigame'];
/** what a platform takes after its own files: Douyin and mini games those of WeChat (mini programs) */
const alike = { douyin: ['weapp'], minigame: ['weapp'] };

/** .web.ts(x) or .native.ts(x) or .ios.ts(x) ... before .ts(x) */
const resolveExtensions = (platform) =>
  ['.tsx', '.ts', '.js', '.json'].flatMap((e) => [`.${platform}${e}`, ...(alike[platform] || []).map((p) => `.${p}${e}`), ...(natives.includes(platform) ? [`.native${e}`] : []), e]);

/**
 * The keys of an env file (those of lupine-build: KEY=value, # comments, KEY+=more, KEY*=END ... END, #!import file).
 * @param {string} file
 * @returns {Record<string, string>}
 */
const readEnv = (file) => {
  let result = {};
  if (!fs.existsSync(file)) return result;
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const [key0, value = ''] = lines[i].split(/=(.*)/s);
    const key = key0.trim();
    if (key.startsWith('#!import ')) result = { ...result, ...readEnv(path.join(path.dirname(file), key.slice(9).trim())) };
    else if (!key || key.startsWith('#')) continue;
    else if (key.endsWith('+')) result[key.slice(0, -1)] += value;
    else if (key.endsWith('*')) {
      const block = [];
      for (i++; i < lines.length && lines[i].trim() !== value.trim(); i++) block.push(lines[i]);
      result[key.slice(0, -1)] = block.join('\n');
    } else result[key] = value;
  }
  return result;
};

/**
 * What the code sees of an env file: NODE_ENV, and the keys that start with WEB. or <app>.WEB. (public: the server
 * gives them to every browser), without that start. Variables of the process come first, as in lupine-build.
 * @param {Record<string, string | undefined>} env
 * @param {string} appName
 */
const webEnvOf = (env, appName) => {
  const web = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith('WEB.')) web[key.slice(4)] = value;
  }
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith(`${appName}.WEB.`)) web[key.slice(appName.length + 5)] = value;
  }
  return web;
};

/**
 * The keys of an env file that a native app has too, as webEnv() (lupineNative.env of its package.json): any keys, not
 * only WEB.* (a key the app needs that the server keeps from browsers, such as CMS_PACK_KEY of lupine.cms). KEY:<app>
 * before KEY. Only native apps: never a web page or a mini program (whoever opens them would see them).
 * @param {Record<string, string | undefined>} env
 * @param {string} appName
 * @param {unknown} keys
 */
const appEnvOf = (env, appName, keys) => {
  const out = {};
  for (const key of Array.isArray(keys) ? keys : []) {
    if (typeof key !== 'string' || !key) continue;
    const value = env[`${key}:${appName}`] ?? env[key];
    if (value !== undefined && value !== '') out[key] = value;
  }
  return out;
};

/**
 * The constants of a bundle.
 * @param {{ nodeEnv: string, variant?: string, version?: string, build?: number | string, webEnv?: Record<string, string | undefined> }} values
 */
const defines = ({ nodeEnv, variant = '', version = '0.0.0', build = 1, webEnv = {} }) => ({
  // development, production or another one of the env file
  'process.env.NODE_ENV': JSON.stringify(nodeEnv),
  // lupine-native --variant=...
  APP_VARIANT: JSON.stringify(variant),
  // "version" of the package.json of the app, lupineNative.build
  APP_VERSION: JSON.stringify(version),
  APP_BUILD: String(Number(build) || 1),
  // webEnv() of lupine.native.core
  __LUPINE_WEB_ENV__: JSON.stringify(webEnv),
});

module.exports = { loaders, natives, resolveExtensions, readEnv, webEnvOf, appEnvOf, defines };
