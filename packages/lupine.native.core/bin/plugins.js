// The plugins of an app: "lupineNative": { "plugins": { "wechat": { "appId": "..." } } } in its package.json.
// A plugin is a folder of lupine.native.plugins (its name) or an npm package; what it brings along for each platform is in "lupineNative" of its own package.json:
//   android: { sources, manifest, dependencies }        ios, macos: { sources, frameworks, libraries, flags, xcframeworks, resources,
//   modules: classes, res                               urlSchemes, queriesSchemes, plist, entitlements, privacy }
//   windows, macos: { packages: [{ name, url, sha256, files: { "path inside": "name next to the program" } }] }; {arch}: x64 or arm64
// and for all of them C++:   cpp: { sources, register: "function(lupine::Modules&)" }
// {{id}} (of the app) and {{option}} are filled in, also in source files.
const fs = require('fs');
const path = require('path');
const deps = require('./deps');

const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (all, name) => (values[name] === undefined ? all : String(values[name])));
const deepFill = (value, values) =>
  typeof value === 'string' ? fill(value, values)
  : Array.isArray(value) ? value.map((v) => deepFill(v, values)).filter((v) => !/^$|\{\{\w+\}\}/.test(v))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepFill(v, values)]))
  : value;

exports.load = (appDir, config, platform) =>
  Object.entries(config.plugins || {}).flatMap(([name, options]) => {
    const dir = path.dirname(require.resolve(`${/[./]/.test(name) ? name : `lupine.native.plugins/${name}`}/package.json`, { paths: [appDir, __dirname] }));
    const values = { ...options, id: config.id, name: config.name };
    const own = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).lupineNative || {};
    // an option that isn't given removes what needs it
    return own[platform] ? [{ name, dir, values, cpp: own.cpp, spec: deepFill(own[platform], values) }] : [];
  });

/** Copies a folder of sources, with the values filled in. Unchanged files keep their time. Returns the files. */
const copy = (from, to, values) => {
  const files = [];
  for (const name of fs.readdirSync(from)) {
    const source = path.join(from, name);
    const target = path.join(to, name);
    if (fs.statSync(source).isDirectory()) files.push(...copy(source, target, values));
    else {
      const old = fs.existsSync(target) ? fs.readFileSync(target) : null;
      const binary = /\.(png|jpg|webp|jar|aar|a)$/.test(name);
      const data = binary ? fs.readFileSync(source) : Buffer.from(fill(fs.readFileSync(source, 'utf8'), values));
      fs.mkdirSync(to, { recursive: true });
      if (!old || !old.equals(data)) fs.writeFileSync(target, data);
      files.push(target);
    }
  }
  return files;
};

// what is there but doesn't belong to a plugin any more
const removeOthers = (dir, keep) => {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    if (fs.statSync(file).isDirectory()) removeOthers(file, keep);
    else if (!keep.has(file)) fs.rmSync(file);
  }
};

/** The C++ of the plugins: a file for cpp/CMakeLists.txt, '' if there is none. */
exports.cpp = (list, outDir) => {
  const dir = path.join(outDir, 'plugins-cpp');
  const own = list.filter((p) => p.cpp);
  if (!own.length) return '';
  const keep = new Set();
  for (const { name, dir: from, values, cpp } of own) copy(path.join(from, cpp.sources), path.join(dir, name), values).forEach((f) => keep.add(f));
  const write = (name, text) => {
    const file = path.join(dir, name);
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
    keep.add(file);
    return file;
  };
  const index = write('plugins.cpp', `#include <lupine/modules.h>\n\n${own.map((p) => `void ${p.cpp.register}(lupine::Modules&);\n`).join('')}void lupineRegisterPlugins(lupine::Modules& modules) {\n${own.map((p) => `  ${p.cpp.register}(modules);\n`).join('')}}\n`);
  const sources = [index, ...[...keep].filter((f) => f !== index && /\.(c|cpp)$/.test(f))];
  const file = write('plugins.cmake', `set(LUPINE_PLUGIN_CPP_SOURCES\n${sources.map((f) => `  "${f.replace(/\\/g, '/')}"\n`).join('')})\n`);
  removeOthers(dir, keep);
  return file;
};

/** What comes next to the program (macOS: into Resources). */
exports.files = async (list, dir, arch) => {
  for (const { spec } of list)
    for (const x of spec.packages || []) {
      const from = await deps.fetchPackage(x.name, x);
      fs.mkdirSync(dir, { recursive: true });
      for (const [inside, name] of Object.entries(x.files)) fs.copyFileSync(path.join(from, inside.replace('{arch}', arch)), path.join(dir, name));
    }
};

// lupineNative.httpHosts: domains (with their subdomains) that have no https; to any other an app speaks only https
const httpHosts = (config) =>
  (config?.httpHosts || []).map((h) => {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(h)) throw new Error(`lupineNative.httpHosts: "${h}" is not the name of a host (such as "example.com")`);
    return h.toLowerCase();
  });

/** debug: http to any host, for servers of the developer. -> { dir, dependencies, manifest: { root, application, attributes } } */
exports.android = (list, outDir, config, debug) => {
  const dir = path.join(outDir, 'plugins');
  const keep = new Set();
  const manifest = { root: '', application: '', attributes: '' };
  const modules = [];
  for (const { dir: from, values, spec } of list) {
    if (spec.sources) copy(path.join(from, spec.sources), path.join(dir, 'java'), values).forEach((f) => keep.add(f));
    if (spec.res) copy(path.join(from, spec.res), path.join(dir, 'res'), values).forEach((f) => keep.add(f));
    if (spec.manifest) {
      const xml = fill(fs.readFileSync(path.join(from, spec.manifest), 'utf8'), values);
      // not if it is for an option that isn't given
      const inner = /\{\{\w+\}\}/.test(xml) ? '' : /<manifest[^>]*>([\s\S]*)<\/manifest>/.exec(xml)[1];
      manifest.application += (/<application[^>]*>([\s\S]*)<\/application>/.exec(inner) || [])[1] || '';
      manifest.root += inner.replace(/<application[^>]*>[\s\S]*<\/application>/, '');
    }
    modules.push(...(spec.modules || []));
  }
  const index = path.join(dir, 'java', 'Plugins.kt');
  fs.mkdirSync(path.dirname(index), { recursive: true });
  fs.mkdirSync(path.join(dir, 'res'), { recursive: true });
  const text = `package com.uuware.lupine\n\ninternal val plugins: List<(ModuleHost) -> Module> = listOf(${modules.map((m) => `{ ${m}(it) }`).join(', ')})\n`;
  if (!fs.existsSync(index) || fs.readFileSync(index, 'utf8') !== text) fs.writeFileSync(index, text);
  keep.add(index);
  const hosts = httpHosts(config);
  if (hosts.length) {
    const file = path.join(dir, 'res', 'xml', 'lupine_network.xml');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n  <base-config cleartextTrafficPermitted="${!!debug}" />\n  <domain-config cleartextTrafficPermitted="true">\n${hosts.map((h) => `    <domain includeSubdomains="true">${h}</domain>\n`).join('')}  </domain-config>\n</network-security-config>\n`);
    keep.add(file);
    manifest.attributes = ' android:networkSecurityConfig="@xml/lupine_network"';
  }
  removeOthers(dir, keep);
  return { dir, dependencies: list.flatMap((p) => p.spec.dependencies || []), manifest };
};

// lupineNative.permissions on Android; any other name is that of an Android permission
const permissions = {
  microphone: ['RECORD_AUDIO'],
  camera: ['CAMERA'],
  location: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'],
  notifications: ['POST_NOTIFICATIONS', 'RECEIVE_BOOT_COMPLETED'],
  biometrics: ['USE_BIOMETRIC'],
  motion: [],
  photos: [],
  // what the app plays or speaks goes on in the background (mediaControls): Google Play asks for a declaration
  backgroundAudio: ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK'],
};
/** what a permission needs in the <application> of the manifest */
exports.androidApplication = (config) =>
  (config.permissions || []).includes('backgroundAudio') ? '<service android:name="com.uuware.lupine.PlaybackService" android:exported="false" android:foregroundServiceType="mediaPlayback" />' : '';
/**
 * HarmonyOS: the ArkTS of each plugin into entry/src/main/ets/plugins/<name> of the project, and plugins/index.ets that
 * makes them (shells/harmony/entry/src/main/ets/plugins/Plugin.ets: LupinePlugin). Its "harmony":
 *   { sources, modules: [class names, each in sources/<class>.ets], dependencies: { ohpm name: version },
 *     querySchemes: [schemes of other apps that it opens], permissions: [ohos.permission.X without the prefix],
 *     metadata: [{ name, value }] of the module (client_id of AppGallery Connect; not when its option isn't given) }
 * -> { dependencies, querySchemes, permissions, metadata }
 */
exports.harmony = (list, project) => {
  const dir = path.join(project, 'entry/src/main/ets/plugins');
  // what an earlier build had: only Plugin.ets and index.ets of the shell stay
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (fs.statSync(path.join(dir, name)).isDirectory()) fs.rmSync(path.join(dir, name), { recursive: true });
  const out = { dependencies: {}, querySchemes: [], permissions: [], metadata: [] };
  const made = [];
  for (const { name, dir: from, values, spec } of list) {
    const folder = name.replace(/[^\w-]/g, '_');
    if (spec.sources) copy(path.join(from, spec.sources), path.join(dir, folder), values);
    for (const m of spec.modules || []) made.push({ folder, name: m });
    Object.assign(out.dependencies, spec.dependencies || {});
    out.querySchemes.push(...(spec.querySchemes || []));
    out.permissions.push(...(spec.permissions || []));
    for (const m of spec.metadata || []) if (m.value && !/\{\{\w+\}\}/.test(m.value) && !out.metadata.some((x) => x.name === m.name)) out.metadata.push({ name: m.name, value: String(m.value) });
  }
  if (made.length)
    fs.writeFileSync(path.join(dir, 'index.ets'),
      `import { common } from '@kit.AbilityKit';\nimport { LupinePlugin } from './Plugin';\n${made.map((m) => `import { ${m.name} } from './${m.folder}/${m.name}';\n`).join('')}\n` +
      `// the plugins of the app (written by lupine-native, bin/plugins.js)\nexport function createPlugins(context: common.UIAbilityContext): LupinePlugin[] {\n  return [${made.map((m) => `new ${m.name}(context)`).join(', ')}];\n}\n`);
  return out;
};

exports.androidPermissions = (config) => (config.permissions || []).flatMap((p) => permissions[p] || [p]);

// lupineNative.permissions on HarmonyOS: [name, reason] (a reason for those that the user grants); any other name is
// that of a HarmonyOS permission (ohos.permission.X), granted by the system
const harmonyPermissions = {
  microphone: [['MICROPHONE', 'listens to what you play.']],
  camera: [['CAMERA', 'takes photos that you add.']],
  location: [['APPROXIMATELY_LOCATION', 'uses your location.'], ['LOCATION', 'uses your location.']],
  biometrics: [['ACCESS_BIOMETRIC']],
  motion: [['ACCELEROMETER'], ['GYROSCOPE']],
  // reminders of the system (reminderAgentManager), they come also when the app does not run
  notifications: [['PUBLISH_AGENT_REMINDER']],
  photos: [],
  backgroundAudio: [['KEEP_BACKGROUND_RUNNING']],
};
exports.harmonyPermissions = (config) =>
  (config.permissions || []).flatMap((p) => harmonyPermissions[p] || [[p.replace(/^ohos\.permission\./, '')]]).map(([name, reason]) => ({ name: `ohos.permission.${name}`, reason: reason && `${config.title || config.name} ${reason}` }));

// and the usage texts on iOS and macOS; others with lupineNative.ios.plist
const usageTexts = ({ name, permissions = [] }) => ({
  NSMicrophoneUsageDescription: `${name} listens to what you play.`,
  NSCameraUsageDescription: `${name} takes photos that you add.`,
  NSPhotoLibraryAddUsageDescription: `${name} saves images to your photos.`,
  // a server on the local network (a development server, a device at home): without it iOS asks nothing, and the
  // requests to the network wait for ever
  NSLocalNetworkUsageDescription: `${name} connects to servers on your local network.`,
  ...(permissions.includes('location') && { NSLocationWhenInUseUsageDescription: `${name} uses your location.`, NSLocationUsageDescription: `${name} uses your location.` }),
  ...(permissions.includes('biometrics') && { NSFaceIDUsageDescription: `${name} checks that it is you.` }),
  ...(permissions.includes('motion') && { NSMotionUsageDescription: `${name} follows how the device moves.` }),
});

const toPlist = (value, indent = '  ') =>
  Array.isArray(value) ? `<array>${value.map((v) => toPlist(v)).join('')}</array>`
  : typeof value === 'boolean' ? `<${value}/>`
  : typeof value === 'number' ? `<${Number.isInteger(value) ? 'integer' : 'real'}>${value}</${Number.isInteger(value) ? 'integer' : 'real'}>`
  : typeof value === 'object' ? `<dict>${Object.entries(value).map(([k, v]) => `<key>${k}</key>${toPlist(v)}`).join('')}</dict>`
  : `<string>${String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</string>`;

// an iPad may always be turned: there the app can be beside another one
const orientations = ({ orientation }) => {
  const list = ['Portrait', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight'].map((o) => `UIInterfaceOrientation${o}`);
  return { UISupportedInterfaceOrientations: orientation === 'portrait' ? [list[0]] : orientation === 'landscape' ? list.slice(2) : [list[0], ...list.slice(2)], 'UISupportedInterfaceOrientations~ipad': list };
};

// the APIs of lupine.native.core that need a reason in the privacy manifest of an iOS app (PrivacyInfo.xcprivacy):
// localStorage (NSUserDefaults), the files of the app (fstat, std::filesystem), timers and audio (mach_absolute_time);
// plugins add theirs with "privacy", apps with lupineNative.ios.privacy, as { category: [reasons] }
const privacyApis = {
  NSPrivacyAccessedAPICategoryUserDefaults: ['CA92.1'],
  NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1'],
  NSPrivacyAccessedAPICategorySystemBootTime: ['35F9.1'],
};
const privacyManifest = (apis) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n` +
  `  <key>NSPrivacyTracking</key><false/>\n  <key>NSPrivacyTrackingDomains</key><array/>\n  <key>NSPrivacyCollectedDataTypes</key><array/>\n` +
  `  <key>NSPrivacyAccessedAPITypes</key>${toPlist(Object.entries(apis).map(([type, reasons]) => ({ NSPrivacyAccessedAPIType: type, NSPrivacyAccessedAPITypeReasons: [...new Set(reasons)] })))}\n</dict>\n</plist>\n`;

/** Writes plist.xml, urls.xml, (if there are any) app.entitlements and on iOS PrivacyInfo.xcprivacy; returns variables for CMake. */
exports.apple = async (list, outDir, config, platform) => {
  const dir = path.join(outDir, 'plugins');
  const keep = new Set();
  const all = {
    sources: [],
    libraries: [],
    embed: [],
    resources: [],
    urlSchemes: [],
    queriesSchemes: [],
    plist: {
      // the encryption of HTTPS and of the system is exempt: no question about export compliance at each upload (an app
      // with encryption of its own: lupineNative.ios.plist / macos.plist { "ITSAppUsesNonExemptEncryption": true })
      ITSAppUsesNonExemptEncryption: false,
      ...usageTexts(config),
      ...(platform === 'ios' && orientations(config)),
      ...(platform === 'ios' && (config.permissions || []).includes('backgroundAudio') && { UIBackgroundModes: ['audio'] }),
      ...config[platform]?.plist,
    },
    entitlements: { ...config[platform]?.entitlements },
    privacy: { ...privacyApis },
  };
  const addPrivacy = (more) => {
    for (const [k, v] of Object.entries(more || {})) all.privacy[k] = [...(all.privacy[k] || []), ...v];
  };
  for (const { name, dir: from, values, spec } of list) {
    if (spec.sources) {
      const files = copy(path.join(from, spec.sources), path.join(dir, name), values);
      files.forEach((f) => keep.add(f));
      all.sources.push(...files.filter((f) => /\.(m|mm|swift|c|cpp)$/.test(f)));
    }
    all.libraries.push(...(spec.frameworks || []).map((f) => `-framework ${f}`), ...(spec.libraries || []).map((l) => `-l${l}`), ...(spec.flags || []));
    for (const x of spec.xcframeworks || []) {
      const at = path.join(await deps.fetchPackage(x.name, x), x.path);
      all.libraries.push(at);
      if (x.embed) all.embed.push(at);
      all.resources.push(...(x.resources || []).map((r) => path.join(path.dirname(at), r)));
    }
    all.urlSchemes.push(...(spec.urlSchemes || []));
    all.queriesSchemes.push(...(spec.queriesSchemes || []));
    Object.assign(all.plist, spec.plist);
    // a list adds to the app's; a text (aps-environment) is the value, unless the app has its own
    for (const [k, v] of Object.entries(spec.entitlements || {}))
      if (typeof v === 'string') all.entitlements[k] ??= v;
      else if (v.length) all.entitlements[k] = [...(all.entitlements[k] || []), ...v];
    addPrivacy(spec.privacy);
  }
  addPrivacy(config[platform]?.privacy);
  if (all.queriesSchemes.length) all.plist.LSApplicationQueriesSchemes = [...new Set(all.queriesSchemes)];
  const write = (name, text) => {
    const file = path.join(dir, name);
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
    keep.add(file);
    return file;
  };
  const entries = (o) => Object.entries(o).map(([k, v]) => `  <key>${k}</key>${toPlist(v)}\n`).join('');
  write('plist.xml', entries(all.plist));
  write('hosts.xml', httpHosts(config).map((h) => `<key>${h}</key><dict><key>NSIncludesSubdomains</key><true/><key>NSExceptionAllowsInsecureHTTPLoads</key><true/></dict>`).join(''));
  write('urls.xml', all.urlSchemes.map((s) => `<dict><key>CFBundleURLName</key><string>${s}</string><key>CFBundleURLSchemes</key><array><string>${s}</string></array></dict>`).join(''));
  const entitlements = Object.keys(all.entitlements).length
    ? write('app.entitlements', `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${entries(all.entitlements)}</dict>\n</plist>\n`)
    : '';
  // the App Store wants it from iOS apps
  if (platform === 'ios') all.resources.push(write('PrivacyInfo.xcprivacy', privacyManifest(all.privacy)));
  removeOthers(dir, keep);
  return {
    LUPINE_PLUGINS: dir,
    LUPINE_PLUGIN_SOURCES: all.sources.join(';'),
    LUPINE_PLUGIN_LIBRARIES: all.libraries.join(';'),
    LUPINE_PLUGIN_EMBED: all.embed.join(';'),
    LUPINE_PLUGIN_RESOURCES: all.resources.join(';'),
    LUPINE_ENTITLEMENTS: entitlements,
  };
};
