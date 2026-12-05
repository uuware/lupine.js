#!/usr/bin/env node
// lupine-native <web|macos|ios|android|windows> [--app=apps/native-demo] [--run] [--release] [--test]
// lupine-native <android|ios> --install [--serial=<id or name>] [--rebuild|--no-build] [--in=<folder or file>] [--run]: onto a phone, see install.js
// lupine-native devices: the connected phones and tablets
// lupine-native bump --app=...: the next version for the stores (1.1.0 -> 1.1.1, build + 1), see bump.js; --bump before a build
// lupine-native icons --app=... [--out=...]: the icons and site.webmanifest of the site (lupine-build) into web/assets
// --app: the folder of the app, or the name of one in apps/ (apps/<name>/lupine.json: "nativeApp", default "app")
// lupine-native test <macos|ios|android|windows> [--app=...]: see test.js
// lupine-native vm --vm="Windows 11" "tasklist": a command in a virtual machine
// lupine-native doctor [platform]: what is missing on this computer
// lupine-native docker <android|windows|web> ...: the same in a container, without the tools here
// lupine-native hermes [--update]: the newest version of Hermes that all platforms have
// --env=<file>: NODE_ENV and the WEB.* keys of an env file of lupine-build get into the bundle (process.env.NODE_ENV,
// webEnv()); default .env.production with --release, otherwise .env.development, in the folder of the app or above it
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { bundle } = require('./bundle');
const webBuild = require('./web-build');
const deps = require('./deps');
const doctor = require('./doctor');
const hermes = require('./hermes');
const icons = require('./icons');
const installer = require('./install');
const plugins = require('./plugins');

const args = process.argv.slice(2);
const testing = args[0] === 'test';
if (testing) args.splice(0, 1, '--test');
const platform = args.find((a) => !a.startsWith('--'));
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`)) || `--${name}=${fallback}`).slice(name.length + 3);

const core = path.join(__dirname, '..');
const isApp = (dir) => fs.existsSync(path.join(dir, 'package.json')) && !!JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).lupineNative;
// --app=apps/my-site/app, --app=apps/my-site or --app=my-site: apps/my-site/<"nativeApp" of its lupine.json, default app>,
// or apps/my-site itself
const appDir = (() => {
  const value = option('app', '.');
  if (isApp(path.resolve(value))) return path.resolve(value);
  for (const site of [path.resolve(value), path.resolve('apps', value)]) {
    const json = fs.existsSync(path.join(site, 'lupine.json')) ? JSON.parse(fs.readFileSync(path.join(site, 'lupine.json'), 'utf8')) : {};
    for (const sub of [json.nativeApp, 'app', '.']) if (sub !== undefined && isApp(path.join(site, sub))) return path.join(site, sub);
  }
  return path.resolve(value);
})();
const app = fs.existsSync(path.join(appDir, 'package.json')) ? JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8')) : {};
if (!app.lupineNative && !['vm', 'hermes', 'doctor', 'docker', 'devices', undefined].includes(platform)) {
  console.error(`${path.join(appDir, 'package.json')} has no "lupineNative": --app=<folder of the app, or its name in apps/>`);
  process.exit(2);
}
const config = { name: 'LupineApp', id: 'com.example.lupine', ...app.lupineNative };
// --variant: for example a store; its settings in lupineNative.variants replace the others, and the app sees APP_VARIANT
const variant = option('variant', '');
if (variant && !config.variants?.[variant]) throw new Error(`lupineNative.variants has no ${variant}`);
Object.assign(config, config.variants?.[variant]);
// --id: another app next to the released one
if (testing && config.id !== 'com.example.lupine' && option('id', '') === config.id) throw new Error(`--id=${config.id}: a test deletes what its app has stored, it needs another id than the released app`);
// tests clear what their app has stored: never that of the released one
config.id = option('id', testing ? `${config.id}.test` : config.id);
const release = flag('release');
const test = flag('test');
// --engine, lupineNative.engine: hermes or quickjs
const engine = option('engine', config.engine || 'hermes');
// --hermes, lupineNative.hermes: source (Hermes is built once and becomes part of the program) or prebuilt (the libraries of Meta and Microsoft)
const hermesMode = engine === 'hermes' && platform !== 'web' ? option('hermes', config.hermes || 'source') : '';
if (hermesMode && !['source', 'prebuilt'].includes(hermesMode)) throw new Error('--hermes: source or prebuilt');
const prebuilt = hermesMode === 'prebuilt';
let hermesStatic = '';
const fast = testing && flag('fast');
const shell = path.resolve(option('shell', path.join('dist', 'native', `test-shell-${platform}${flag('device') ? '-device' : ''}${engine === 'hermes' ? '' : `-${engine}`}${prebuilt ? '-prebuilt' : ''}`)));
// "nativeOut" of a lupine.json in the folder of the app or above it (that of lupine-build, from the project folder):
// where the apps are built, <nativeOut>/<name of the app>/<platform>[-<variant>]; default dist/native; --out: another folder
const siteDir = (() => {
  for (let dir = appDir; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'lupine.json'))) return dir;
    if (dir === process.cwd() || dir === path.dirname(dir)) return '';
  }
})();
const site = siteDir ? JSON.parse(fs.readFileSync(path.join(siteDir, 'lupine.json'), 'utf8')) : {};
const nativeOut = site.nativeOut || path.join('dist', 'native');
let outDir = path.resolve(option('out', path.join(nativeOut, app.name || '', `${platform || ''}${variant ? `-${variant}` : ''}`)));
const shellDir = path.join(core, 'shells', platform || '');

const adbPath = () => path.join(doctor.androidSdk(), 'platform-tools/adb');
// --install, --install=<folder or file>, --in=<folder or file>
const installFrom = option('in', '') || option('install', '');
const installing = flag('install') || !!installFrom;
// the device of --install and --run (android, ios with --device), chosen before the build
let target = null;
const deliver = async (result) => {
  const adb = platform === 'android' ? adbPath() : '';
  if (!target) target = await installer.chooseDevice(platform, adb, option('serial', ''));
  installer.install(platform, { adb, device: target, result, id: config.id, run: flag('run'), sh });
};
const apkPath = (type) => path.join(outDir, 'build/outputs/apk', type.toLowerCase(), `app-${type.toLowerCase()}.apk`);
const iosDevicePath = () => path.join(outDir, 'build-device', 'Release-iphoneos', `${config.name}.app`);

const sh = (cmd, list, options) => {
  console.log(`[lupine-native] ${[cmd, ...list].join(' ')}`);
  // node starts a .bat only through cmd (gradlew.bat on Windows)
  if (/\.(bat|cmd)$/i.test(cmd)) {
    const quoted = [cmd, ...list].map((a) => `"${String(a).replace(/"/g, '""')}"`).join(' ');
    return execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${quoted}"`], { stdio: 'inherit', windowsVerbatimArguments: true, ...options });
  }
  execFileSync(cmd, list, { stdio: 'inherit', ...options });
};

// lupineNative.<macos|windows>.files: { "ffmpeg": "bin/macos" } puts a folder next to the program, see desktop.folder
const stageFiles = async () => {
  const dir = path.join(outDir, 'files');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [to, from] of Object.entries(config[platform]?.files || {})) fs.cpSync(path.resolve(appDir, from), path.join(dir, to), { recursive: true });
  await plugins.files(plugins.load(appDir, config, platform), dir, platform === 'macos' ? process.arch : 'x64');
  if (platform === 'macos' && fs.existsSync(dir))
    for (const name of fs.readdirSync(dir, { recursive: true })) {
      const file = path.join(dir, name);
      const head = fs.statSync(file).isFile() && fs.readFileSync(file).subarray(0, 4).toString('hex');
      if (head && /^(cffaedfe|cafebabe)$/.test(head)) sh('codesign', ['--force', '--sign', '-', file]);
    }
  return fs.existsSync(dir) ? dir : '';
};

/** what goes to CMake */
const engineDefines = async () => ({
  LUPINE_ENGINE: engine === 'quickjs' ? engine : platform === 'windows' && prebuilt ? 'napi' : 'jsi',
  HERMES_STATIC: hermesStatic,
  QUICKJS: engine === 'quickjs' ? (await deps.quickjs()).dir : '',
});
/** the bytecode compiler */
const compilerOf = async () => (engine === 'quickjs' ? (await deps.quickjs()).tool : deps.hermesc());

// --env: the env file (variables of the process come first, as in lupine-build)
const envFile = (() => {
  if (option('env', '')) return path.resolve(option('env', ''));
  const name = release ? '.env.production' : '.env.development';
  for (let dir = appDir; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, name))) return path.join(dir, name);
    if (dir === path.dirname(dir)) return '';
  }
})();
const env = { ...(envFile ? webBuild.readEnv(envFile) : {}), ...process.env };

// the markdown of a site of lupine.press ("markdownEntryPoints" of lupine.json: lupine.press/native), as lupine-build makes it
const buildMarkdown = async () => {
  const md = site.markdownEntryPoints;
  if (!md || !md.indir || !md.outdir) return;
  let dev = null;
  try {
    dev = require(require.resolve('lupine.api/dev', { paths: [process.cwd(), siteDir] }));
  } catch {
    return console.log('[lupine-native] markdownEntryPoints: without lupine.api (and marked, gray-matter) the markdown is not built again');
  }
  await dev.markdownProcessOnEnd(path.join(siteDir, md.indir), path.join(siteDir, md.outdir));
};

const makeBundle = async () => {
  if (envFile) console.log(`[lupine-native] env: ${path.relative(process.cwd(), envFile)}`);
  await buildMarkdown();
  const web = platform === 'web';
  const entry = path.join(appDir, test && !web ? config.entry.test : web ? config.entry.web : config.entry.native);
  // the web entry exports start(container) for the page of a site (lupine-build); here the app is the whole page
  const starter = path.join(outDir, '.start.js');
  if (web) fs.mkdirSync(outDir, { recursive: true });
  if (web) fs.writeFileSync(starter, `import * as app from ${JSON.stringify(entry)};\nif (typeof app.start === 'function') app.start(document.body);\n`);
  const file = await bundle({
    entry: web ? starter : entry,
    out: path.join(outDir, 'app.js'),
    platform,
    release,
    compiler: platform === 'web' ? '' : await compilerOf(),
    engine,
    // debug builds, too, where the engine has no compiler; and hermes.dll has no switch for ES6 block scoping
    bytecode: release || hermesMode === 'source' || platform === 'windows',
    // --define=NAME=value: a constant of the bundle (a string), such as the part that a test runs
    define: {
      ...webBuild.defines({ nodeEnv: env.NODE_ENV || (release ? 'production' : 'development'), variant, version: app.version, build: config.build, webEnv: webBuild.webEnvOf(env, site.name || app.name) }),
      ...(testing && flag('slow-shots') && { __SLOW_SHOTS__: 'true' }),
      ...Object.fromEntries(args.filter((a) => a.startsWith('--define=')).map((a) => a.slice(9).split('=')).map(([k, ...v]) => [k, JSON.stringify(v.join('='))])),
    },
    watch: flag('watch'),
  });
  console.log(`[lupine-native] ${path.relative(process.cwd(), file)} ${(fs.statSync(file).size / 1024).toFixed(1)} KB`);
  return file;
};

const cmake = (build, defines, generator = [], buildArgs = ['--parallel', option('jobs', '8')]) => {
  const all = {
    LUPINE_CORE: core,
    LUPINE_DEPS: deps.root,
    LUPINE_APP_NAME: config.name,
    // Apple: it goes into Info.plist
    LUPINE_APP_TITLE: platform === 'windows' ? config.title || config.name : (config.title || config.name).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
    LUPINE_APP_BUILD: config.build || 1,
    LUPINE_APP_ID: config.id,
    LUPINE_APP_VERSION: app.version,
    LUPINE_APP_SCHEME: config.scheme || config.id.replace(/\W/g, ''),
    LUPINE_ASSETS: fs.existsSync(path.join(outDir, 'assets')) ? path.join(outDir, 'assets') : '',
    // "1200x800", desktops
    ...(config.window && { LUPINE_WINDOW: config.window }),
    LUPINE_APP_MODULES: config.modules ? path.join(appDir, config.modules) : '',
    LUPINE_PLUGIN_CPP: plugins.cpp(plugins.load(appDir, config, platform), outDir),
    LUPINE_PERMISSIONS: (config.permissions || []).join(';'),
    LUPINE_TESTING: test ? 'ON' : 'OFF',
    CMAKE_BUILD_TYPE: 'Release',
    ...defines,
  };
  const list = Object.entries(all).map(([k, v]) => `-D${k}=${v}`);
  // a build of another source folder (the project or lupine.native.core moved): cmake refuses it, so it starts again
  const cache = path.join(build, 'CMakeCache.txt');
  const source = fs.existsSync(cache) && /^CMAKE_HOME_DIRECTORY:INTERNAL=(.*)$/m.exec(fs.readFileSync(cache, 'utf8'))?.[1];
  const real = (p) => (fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p));
  if (source && real(source) !== real(shellDir)) fs.rmSync(build, { recursive: true, force: true });
  sh('cmake', ['-S', shellDir, '-B', build, ...generator, ...list]);
  sh('cmake', ['--build', build, '--config', 'Release', ...buildArgs]);
};

// A bundle of an earlier build (another of app.js / app.hbc / app.qbc) must not stay in the app.
const removeOldBundles = (...dirs) =>
  dirs.forEach((dir) => ['app.js', 'app.hbc', 'app.qbc'].forEach((f) => fs.rmSync(path.join(dir, f), { force: true })));

// Windows, --one-file (release builds by default, --no-one-file): the program contains the code and the assets, where nobody
// changes them. Libraries stay next to it: a program that writes libraries and loads them looks like malware.
// What is in the pack: see pack.cpp
const makePack = (files) => {
  const list = Object.entries(files).map(([name, file]) => ({ name: Buffer.from(name), data: fs.readFileSync(file) }));
  let offset = 8 + list.reduce((n, f) => n + 16 + f.name.length, 0);
  const head = Buffer.alloc(8);
  const heads = [head];
  const datas = [];
  for (const f of list) {
    const gap = -offset & 15;
    const h = Buffer.alloc(16);
    h.writeUInt32LE(f.name.length, 0);
    h.writeUInt32LE(f.data.length, 4);
    h.writeBigUInt64LE(BigInt(offset + gap), 8);
    heads.push(h, f.name);
    datas.push(Buffer.alloc(gap), f.data);
    offset += gap + f.data.length;
  }
  head.write('LPK1');
  head.writeUInt32LE(list.length, 4);
  const script = path.join(outDir, 'pack.rc');
  fs.writeFileSync(`${script}.bin`, Buffer.concat([...heads, ...datas]));
  fs.writeFileSync(script, `LUPINE_PACK RCDATA "${`${script}.bin`.replace(/\\/g, '/')}"\n`);
  return script;
};
const filesIn = (dir, to) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []).flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name), `${to}${e.name}/`) : [[to + e.name, path.join(dir, e.name)]]));

const platforms = {
  async web() {
    // a static page with the app (bench, size, a site without a server); the site of lupine.api has its own page.
    // --watch: bundles again when a source changes
    fs.mkdirSync(outDir, { recursive: true });
    const title = (config.title || config.name || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    fs.writeFileSync(
      path.join(outDir, 'index.html'),
      `<!doctype html>\n<html>\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />\n    <title>${title}</title>\n    <style>\n      html,\n      body {\n        height: 100%;\n        margin: 0;\n      }\n    </style>\n  </head>\n  <body>\n    <script src="app.js"></script>\n  </body>\n</html>\n`
    );
    icons.web(appDir, config, outDir);
    await makeBundle();
    return path.join(outDir, 'index.html');
  },

  async macos() {
    if (prebuilt) await deps.hermesApple();
    else if (engine === 'hermes') hermesStatic = await hermes.build({ platform: 'macos', arch: process.arch === 'arm64' ? 'arm64' : 'x86_64' });
    const file = await makeBundle();
    const build = path.join(outDir, 'build');
    removeOldBundles(path.join(build, `${config.name}.app/Contents/Resources`));
    cmake(build, { LUPINE_BUNDLE: file, ...(await engineDefines()), LUPINE_FILES: await stageFiles(), ...icons.macos(appDir, config, outDir), ...(await plugins.apple(plugins.load(appDir, config, 'macos'), outDir, config, 'macos')) });
    const result = path.join(build, `${config.name}.app`);
    if (flag('run')) sh(path.join(result, 'Contents/MacOS', config.name), []);
    return result;
  },

  // the simulator by default; --device builds for a device (unsigned unless --team=<id>). Only what is already on this
  // Mac is used for signing; --provision lets Xcode register the app id and the device with Apple.
  async ios() {
    const file = await makeBundle();
    const device = flag('device') || installing;
    const team = option('team', '');
    const sdk = device ? 'iphoneos' : 'iphonesimulator';
    const build = path.join(outDir, device ? 'build-device' : 'build');
    removeOldBundles(path.join(build, `Release-${sdk}`, `${config.name}.app`));
    const plugin = await plugins.apple(plugins.load(appDir, config, 'ios'), outDir, config, 'ios');
    const arch = device ? 'arm64' : process.arch === 'arm64' ? 'arm64' : 'x86_64';
    if (prebuilt) await deps.hermesApple();
    else if (engine === 'hermes') hermesStatic = await hermes.build({ platform: 'ios', arch, simulator: !device });
    cmake(
      build,
      { ...plugin, ...(await engineDefines()), ...icons.ios(appDir, config, outDir), LUPINE_BUNDLE: file, LUPINE_TEAM: team, CMAKE_SYSTEM_NAME: 'iOS', CMAKE_OSX_SYSROOT: sdk, CMAKE_OSX_ARCHITECTURES: arch, CMAKE_OSX_DEPLOYMENT_TARGET: '15.1' },
      ['-G', 'Xcode'],
      ['--', '-sdk', sdk, '-quiet', ...(flag('provision') ? ['-allowProvisioningUpdates'] : []), ...(!device ? ['CODE_SIGN_IDENTITY=-'] : team ? [] : ['CODE_SIGNING_ALLOWED=NO'])]
    );
    const result = path.join(build, `Release-${sdk}`, `${config.name}.app`);
    if (flag('run') && !device) {
      // --simulator=<name or id>, otherwise one that is already booted
      const target = option('simulator', 'booted');
      if (target === 'booted') doctor.bootSimulator();
      sh('xcrun', ['simctl', 'install', target, result]);
      sh('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', target, config.id]);
    } else if (flag('run') || installing) {
      // --serial=<udid or part of the name> of the device; otherwise the only one, or a question
      await deliver(result);
    }
    return result;
  },

  // on Windows with Visual Studio; elsewhere with llvm-mingw, which is downloaded (--llvm-mingw=dir or LLVM_MINGW: another one)
  async windows() {
    await deps.ensure('webview2-windows');
    const file = await makeBundle();
    const build = path.join(outDir, 'build');
    const mingw = option('llvm-mingw', '') || process.env.LLVM_MINGW || (process.platform === 'win32' ? '' : await deps.llvmMingw());
    if (prebuilt) {
      if (!(await deps.hermesDll(file))) throw new Error('Microsoft has no hermes.dll for this bytecode: --hermes=source');
    } else if (engine === 'hermes') hermesStatic = await hermes.build({ platform: 'windows', mingw: mingw && path.resolve(mingw), toolchain: path.join(shellDir, 'mingw.cmake'), arch: !mingw && process.arch === 'arm64' ? 'arm64' : 'x64' });
    removeOldBundles(build, path.join(build, 'Release'));
    if (!prebuilt) [build, path.join(build, 'Release')].forEach((d) => fs.rmSync(path.join(d, 'hermes.dll'), { force: true }));
    const webview = /type: ?"webview"/.test(fs.readFileSync(file.replace(/\.\w+$/, '.js'), 'utf8'));
    const oneFile = flag('one-file') || (release && !test && !flag('no-one-file'));
    const pack = oneFile
      ? makePack({
          [path.basename(file)]: file,
          ...Object.fromEntries(filesIn(path.join(outDir, 'assets'), 'assets/')),
        })
      : '';
    if (oneFile) [build, path.join(build, 'Release')].forEach((d) => fs.rmSync(path.join(d, 'assets'), { recursive: true, force: true }));
    cmake(build, {
      LUPINE_BUNDLE: file,
      LUPINE_PACK: pack,
      ...(await engineDefines()),
      // the loader of WebView2 comes only with an app that has a <WebView>
      LUPINE_WEBVIEW: webview ? 'ON' : 'OFF',
      // the reader of WebP only with an app that has such pictures, or says so (for those of the network)
      LUPINE_WEBP: config.windows?.webp || filesIn(path.join(outDir, 'assets'), '').some(([name]) => /\.webp$/i.test(name)) ? await deps.webp() : '',
      LUPINE_FILES: await stageFiles(),
      ...icons.windows(appDir, config, outDir),
      ...(mingw ? { CMAKE_TOOLCHAIN_FILE: path.join(shellDir, 'mingw.cmake'), LLVM_MINGW: path.resolve(mingw) } : {}),
    });
    const result = path.join(build, process.platform === 'win32' && !mingw ? 'Release' : '', `${config.name}.exe`);
    if (flag('run')) sh(...(process.platform === 'win32' ? [result, []] : [require('./wine').program(), [result], { env: require('./wine').environment() }]));
    return result;
  },

  async android() {
    if (engine !== 'hermes') throw new Error('Android: Hermes only');
    const file = await makeBundle();
    const assets = path.join(outDir, 'package');
    fs.rmSync(assets, { recursive: true, force: true });
    fs.mkdirSync(assets, { recursive: true });
    fs.copyFileSync(file, path.join(assets, path.basename(file)));
    if (fs.existsSync(path.join(outDir, 'assets'))) fs.cpSync(path.join(outDir, 'assets'), path.join(assets, 'assets'), { recursive: true });
    const plugin = plugins.android(plugins.load(appDir, config, 'android'), outDir);
    const permissions = plugins.androidPermissions(config).map((p) => `  <uses-permission android:name="android.permission.${p}" />\n`).join('');
    const manifest = path.join(outDir, 'AndroidManifest.xml');
    fs.writeFileSync(manifest, `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n${permissions}${plugin.manifest.root}  <application>${plugin.manifest.application}</application>\n</manifest>\n`);
    const sdk = doctor.androidSdk();
    const abis = option('abis', 'arm64-v8a,x86_64');
    if (!prebuilt) for (const arch of abis.split(',')) hermesStatic = (await hermes.build({ platform: 'android', arch, sdk })).replace(`-${arch}-`, '-@ABI@-');
    const type = release ? 'Release' : 'Debug';
    const images = icons.android(appDir, config, outDir);
    const properties = {
      lupineCore: core,
      lupineHermes: prebuilt ? (await deps.hermes()).version : '',
      lupineJsi: prebuilt ? await deps.jsi() : '',
      lupineHermesStatic: hermesStatic,
      lupineOut: outDir,
      lupineAssets: assets,
      lupineAppId: config.id,
      lupineAppName: config.title || config.name,
      lupineAppBuild: config.build || 1,
      lupineSigning: config.android?.signing ? path.resolve(appDir, config.android.signing) : '',
      lupineAppVersion: app.version,
      lupineAppScheme: config.scheme || config.id.replace(/\W/g, ''),
      // "portrait" or "landscape": phones don't turn it
      lupineOrientation: { portrait: 'portrait', landscape: 'sensorLandscape' }[config.orientation] || 'unspecified',
      lupineManifest: manifest,
      lupinePlugins: plugin.dir,
      lupineImages: images.dir,
      ...(images.icon && { lupineIcon: images.icon }),
      // the barcodes of <Camera>
      lupineDependencies: [...plugin.dependencies, ...(fs.readFileSync(file).includes('camera.view') ? ['com.google.zxing:core:3.5.3'] : [])].join(','),
      lupineModules: config.modules ? path.join(appDir, config.modules) : '',
      lupinePluginCpp: plugins.cpp(plugins.load(appDir, config, 'android'), outDir),
      lupineTesting: test ? 'ON' : 'OFF',
      lupineAbis: abis,
    };
    // (npm and git don't always keep that it is a program)
    const [gradle, first] = process.platform === 'win32' ? [path.join(shellDir, 'gradlew.bat'), []] : ['sh', [path.join(shellDir, 'gradlew')]];
    sh(gradle, [...first, `${flag('bundle') ? 'bundle' : 'assemble'}${type}`, '--console=plain', '--project-cache-dir', path.join(outDir, 'gradle'), ...Object.entries(properties).map(([k, v]) => `-P${k}=${v}`)], {
      cwd: shellDir,
      env: { ...process.env, ANDROID_HOME: sdk, ...(doctor.javaHome() && { JAVA_HOME: doctor.javaHome() }) },
    });
    // --bundle: for Google Play
    if (flag('bundle')) return path.join(outDir, 'build/outputs/bundle', type.toLowerCase(), `app-${type.toLowerCase()}.aab`);
    const result = apkPath(type);
    // --serial=<id or part of the name>; otherwise the only device, or a question
    if (flag('run') || installing) await deliver(result);
    return result;
  },
};

// --fast: the native part is built once (in --shell=dir, from the first app that comes) and the scripts of the others go
// into copies of it; for apps with the same plugins and permissions.
const runTest = async () => {
  const tests = require('./test');
  const size = option('size', '');
  if (size && (!/^\d+x\d+$/.test(size) || !['macos', 'windows'].includes(platform))) throw new Error('--size=<width>x<height>: macos and windows only');
  const sdk = platform === 'android' ? doctor.androidSdk() : '';
  let { id } = config;
  let result;
  if (fast) {
    const note = path.join(shell, 'shell.json');
    const own = outDir;
    let made = fs.existsSync(note) ? JSON.parse(fs.readFileSync(note, 'utf8')) : null;
    if (!made || !tests.upToDate(made.result, core, platform)) {
      outDir = shell;
      made = { result: await platforms[platform](), id };
      fs.writeFileSync(note, JSON.stringify(made));
      outDir = own;
    }
    outDir = path.join(own, 'test');
    result = tests.swap(platform, made.result, await makeBundle(), outDir, config, sdk);
    if (platform !== 'macos') id = made.id;
  } else result = await platforms[platform]();
  const outcome = await tests.run({ platform, device: flag('device'), serial: option('serial', ''), result, id, sdk, out: path.join(outDir, 'test-run'), seconds: Number(option('seconds', '300')), vm: option('vm', ''), size, variables: Object.fromEntries(args.filter((x) => x.startsWith('--env=')).map((x) => x.slice(6).split('='))) });
  tests.show(outcome);
  console.log(`[lupine-native] ${path.relative(process.cwd(), path.join(outDir, 'test-run'))}`);
  process.exit(outcome.failed ? 1 : 0);
};

(async () => {
  // lupine-native vm --vm="Windows 11" "tasklist"
  if (platform === 'vm') return require('./test').vmCommand(option('vm', ''), path.resolve('dist/native/vm'), args.filter((a) => !a.startsWith('--'))[1]);
  // lupine-native docker <platform> ...
  if (platform === 'docker') return require('./docker').run(args.slice(args.indexOf('docker') + 1));
  // lupine-native doctor [platform]
  if (platform === 'doctor') return process.exit((await doctor.show(args.filter((a) => !a.startsWith('--'))[1])) ? 0 : 1);
  // lupine-native hermes [--update[=version]]
  if (platform === 'hermes') return deps.showHermes(flag('update') || option('update', ''), option('update', '') || undefined);
  // lupine-native devices
  if (platform === 'devices') {
    let adb = '';
    try {
      adb = adbPath();
    } catch {}
    return installer.show(fs.existsSync(adb) ? adb : '');
  }
  // lupine-native bump --app=...
  if (platform === 'bump') {
    const r = require('./bump').bump(path.join(appDir, 'package.json'));
    return console.log(`[lupine-native] ${path.relative(process.cwd(), appDir)}: version ${r.from} -> ${r.to}, build ${r.build[0]} -> ${r.build[1]}`);
  }
  // lupine-native icons --app=... [--out=<folder>]: the icons of the site from lupineNative.icon, into web/assets
  if (platform === 'icons') {
    const dir = path.resolve(option('out', path.join(siteDir || appDir, 'web', 'assets')));
    const tags = icons.site(appDir, config, dir);
    console.log(`[lupine-native] ${path.relative(process.cwd(), dir)}: favicon.ico, favicon-16x16.png, favicon-32x32.png, apple-touch-icon.png, android-chrome-192x192.png, android-chrome-512x512.png, site.webmanifest`);
    return console.log(`[lupine-native] in the <head> of web/src/index.html (the ones that aren't there yet):\n    ${tags.join('\n    ')}`);
  }
  if (!platforms[platform]) {
    console.error(
      [
        'usage: lupine-native <web|macos|ios|android|windows> [--app=dir] [--run] [--release] [--test]',
        '       lupine-native <android|ios> --install [--serial=<id or name>] [--rebuild|--no-build] [--run]: onto a connected phone',
        '       lupine-native test <macos|ios|android|windows> [--app=dir]: the tests of the app',
        '       lupine-native bump [--app=dir]: the next version (Android and iOS: the same version and build)',
        '       lupine-native icons [--app=dir] [--out=folder]: the icons of the site (web/assets) from lupineNative.icon',
        '       lupine-native devices: the connected phones and tablets',
        '       lupine-native doctor [platform]: what is missing on this computer',
        '       lupine-native docker <android|windows|web> ...: in a container, without the tools here',
      ].join('\n')
    );
    process.exit(2);
  }
  doctor.check(platform, { source: hermesMode === 'source', run: (flag('run') || installing || testing) && !option('vm', '') });
  if (testing) return runTest();
  // --bump: the next version, right before the build (and the code gets it)
  if (flag('bump')) {
    const r = require('./bump').bump(path.join(appDir, 'package.json'));
    app.version = r.to;
    config.build = r.build[1];
    console.log(`[lupine-native] version ${r.from} -> ${r.to}, build ${r.build[0]} -> ${r.build[1]}`);
  }
  if (installing) {
    if (!['android', 'ios'].includes(platform)) throw new Error('--install: android or ios');
    if (flag('bundle')) throw new Error('--install: an .aab is for Google Play and cannot be installed, leave --bundle out');
    // the device first: no question after a build of minutes
    target = await installer.chooseDevice(platform, platform === 'android' ? adbPath() : '', option('serial', ''));
    console.log(`[lupine-native] device: ${target.name}`);
    // --in: from there, nothing is built
    if (installFrom) {
      const outOf = (dir) => {
        const list = platform === 'android' ? ['Release', 'Debug'].map((t) => path.join(dir, 'build/outputs/apk', t.toLowerCase(), `app-${t.toLowerCase()}.apk`)) : [path.join(dir, 'build-device', 'Release-iphoneos', `${config.name}.app`)];
        return list.find((f) => fs.existsSync(f));
      };
      return deliver(installer.given(installFrom, outOf));
    }
    const built = platform === 'android' ? apkPath(release ? 'Release' : 'Debug') : iosDevicePath();
    // a new version is always built
    if (!(await installer.shouldBuild(built, appDir, { rebuild: flag('rebuild') || flag('bump'), noBuild: flag('no-build') }))) return deliver(built);
  }
  const result = await platforms[platform]();
  console.log(`[lupine-native] done: ${path.relative(process.cwd(), result)}`);
})().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
