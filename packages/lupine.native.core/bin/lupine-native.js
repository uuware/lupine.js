#!/usr/bin/env node
// lupine-native <web|macos|ios|android|windows> [--app=apps/native-demo] [--run] [--release] [--test]
// lupine-native <android|ios> --install [--serial=<id or name>] [--rebuild|--no-build] [--in=<folder or file>] [--run]: onto a phone, see install.js
// lupine-native devices: the connected phones and tablets
// lupine-native <ios|android> --open: the project in Xcode / Android Studio (made the first time, --rebuild: made again);
//   they bundle the JS again before each of their builds
// lupine-native ios --ipa --release --device --team=...: for the App Store / TestFlight: archive and .ipa (--provision:
//   Xcode may make the certificates and profiles it needs)
// lupine-native ios --upload [--cert=dist/cert]: the newest .ipa to App Store Connect, with the API key in dist/cert
// lupine-native harmony --release --bundle [--signing=<sign-config.json5>]: the .app for AppGallery Connect (its testing and store);
//   --signing=debug: for a phone of your own (dist/cert/harmony/sign-debug.json5, see harmony-sign.js)
// --aot (experimental, Hermes from source): the JavaScript compiled to machine code (Static Hermes) instead of bytecode
// lupine-native bump --app=...: the next version for the stores (1.1.0 -> 1.1.1, build + 1), see bump.js; --bump before a build
// lupine-native icons --app=... [--out=...]: the icons and site.webmanifest of the site (lupine-build) into web/assets
// --app: the folder of the app, or the name of one in apps/ (apps/<name>/lupine.json: "nativeApp", default "app")
// lupine-native weapp [--open|--preview|--run]: a WeChat mini program (see weapp.js); douyin: the same for Douyin;
// minigame [--open]: a WeChat mini game (minigame.js)
// lupine-native test <macos|ios|android|windows|weapp> [--app=...]: see test.js
// lupine-native dev <macos|ios|android|windows> [--app=...] [--device] [--team=] [--serial=] [--id=] [--host=] [--port=]:
//   hot reload, the app loads new code from its dev server (lupine-build --dev=1) when a source changes; see dev.js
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
const harmonySign = require('./harmony-sign');
const hermes = require('./hermes');
const icons = require('./icons');
const installer = require('./install');
const plugins = require('./plugins');

const args = process.argv.slice(2);
const testing = args[0] === 'test';
if (testing) args.splice(0, 1, '--test');
// lupine-native dev <platform>: see dev.js
const devMode = args[0] === 'dev';
if (devMode) args.splice(0, 1, '--dev');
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
// tests clear what their app has stored: never that of the released one; dev builds stand next to it (--id: the same
// one, where something works only with it)
const releasedId = config.id;
config.id = option('id', testing ? `${config.id}.test` : devMode ? `${config.id}.dev` : config.id);
if (devMode && config.id !== releasedId) config.title = `${config.title || config.name} Dev`;
const release = flag('release');
const test = flag('test');
// --engine, lupineNative.engine: hermes or quickjs
// HarmonyOS: QuickJS (Hermes isn't built for it yet)
const engine = option('engine', config.engine || (platform === 'harmony' ? 'quickjs' : 'hermes'));
if (platform === 'harmony' && engine !== 'quickjs') throw new Error('harmony: --engine=quickjs only, for now');
// --hermes, lupineNative.hermes: source (Hermes is built once and becomes part of the program) or prebuilt (the libraries of Meta and Microsoft)
const hermesMode = engine === 'hermes' && platform !== 'web' ? option('hermes', config.hermes || 'source') : '';
if (hermesMode && !['source', 'prebuilt'].includes(hermesMode)) throw new Error('--hermes: source or prebuilt');
const prebuilt = hermesMode === 'prebuilt';
// --aot (experimental): the app compiled to machine code with Static Hermes (shermes: JS -> C -> the compiler of the platform)
// instead of bytecode for the interpreter; Hermes from source only
const aot = flag('aot') && platform !== 'web';
if (aot && (engine !== 'hermes' || prebuilt)) throw new Error('--aot: Hermes from source only (not --engine=quickjs or --hermes=prebuilt)');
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
let outDir = path.resolve(option('out', path.join(nativeOut, app.name || '', `${platform || ''}${variant ? `-${variant}` : ''}${devMode ? '-dev' : ''}`)));
const shellDir = path.join(core, 'shells', platform || '');

const adbPath = () => path.join(doctor.androidSdk(), 'platform-tools/adb');
/**
 * where a mini program or game on the phone (--device) sends its tests: an Android phone on USB through adb reverse
 * (Wi-Fi networks may keep their devices apart), else this computer's address in the local network
 */
let onlyHere = false; // nobody else in the network has to reach the test runner
const deviceReport = () => {
  const { PORT, lanReport } = require('./minigame');
  const adb = adbPath();
  if (fs.existsSync(adb) && require('child_process').spawnSync(adb, ['reverse', `tcp:${PORT}`, `tcp:${PORT}`]).status === 0) {
    onlyHere = true;
    return `http://127.0.0.1:${PORT}`;
  }
  return lanReport();
};
// --install, --install=<folder or file>, --in=<folder or file>
const installFrom = option('in', '') || option('install', '');
const installing = flag('install') || !!installFrom;
// the device of --install and --run (android, ios with --device), chosen before the build
let target = null;
const deliver = async (result) => {
  const adb = platform === 'android' ? adbPath() : '';
  if (!target) target = await installer.chooseDevice(platform, adb, option('serial', ''));
  if (adb) reverseLocalServer(adb, target.id);
  installer.install(platform, { adb, device: target, result, id: config.id, run: flag('run'), sh });
};
/**
 * The server of the app (WEB.API_BASE_URL of its env file) on this computer (http://127.0.0.1:<port>, localhost,
 * <app>.app.localhost): an Android phone or emulator reaches it as its own 127.0.0.1 through adb reverse (it takes
 * *.localhost for 127.0.0.1 too). serial '': the only device.
 */
const reverseLocalServer = (adb, serial) => {
  const url = webBuild.webEnvOf(env, site.name || app.name).API_BASE_URL || '';
  const local = /^(https?):\/\/(?:127\.0\.0\.1|(?:[a-z0-9-]+\.)*localhost)(?::(\d+))?(?:[/?#]|$)/i.exec(url);
  if (!local || !fs.existsSync(adb)) return;
  const port = local[2] || (local[1].toLowerCase() === 'https' ? '443' : '80');
  const r = require('child_process').spawnSync(adb, [...(serial ? ['-s', serial] : []), 'reverse', `tcp:${port}`, `tcp:${port}`], { encoding: 'utf8' });
  if (r.status === 0) console.log(`[lupine-native] adb reverse tcp:${port}: the device reaches ${url} on this computer`);
  else console.warn(`[lupine-native] adb reverse tcp:${port} failed, the device can't reach ${url}: ${(r.stderr || r.stdout || '').trim()}`);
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

// a release of a program that doesn't run alone (lupineNative.windows.files, a dll, a bundle not in it): <out>/<name>-windows.zip,
// the program in a folder with what it needs next to it; that is what is handed out
const handOut = (program, next) => {
  const dir = path.dirname(program);
  const names = next.filter((name) => fs.existsSync(path.join(dir, name)));
  if (!names.length) return '';
  const folder = `${config.name}/`;
  const entries = [program, ...names.map((name) => path.join(dir, name))].flatMap((file) =>
    fs.statSync(file).isDirectory() ? filesIn(file, `${folder}${path.basename(file)}/`) : [[folder + path.basename(file), file]]
  );
  return require('./zip').zip(entries, path.join(outDir, `${config.name}-windows.zip`));
};

/** what goes to CMake */
const engineDefines = async () => ({
  LUPINE_ENGINE: engine === 'quickjs' ? engine : platform === 'windows' && prebuilt ? 'napi' : 'jsi',
  HERMES_STATIC: hermesStatic,
  QUICKJS: engine === 'quickjs' ? (await deps.quickjs()).dir : '',
  LUPINE_AOT_SOURCE: aot ? path.join(outDir, 'app.c') : '',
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

// --define=NAME=value: a constant of the bundle (a string), such as the part that a test runs
// lupine-native dev: where the app finds the dev server, which build it takes, its version (see dev.js)
let devServer = '';
let devVersion = '';
const bundleDefines = (weapp) => ({
  ...(devMode && { LUPINE_DEV_SERVER: JSON.stringify(devServer), LUPINE_DEV_KEY: JSON.stringify(platform), LUPINE_DEV_SECRET: JSON.stringify(require('./dev').secretOf(env.DEV_TOKEN || '')), LUPINE_DEV_VERSION: JSON.stringify(require('./dev').PLACEHOLDER) }),
  ...webBuild.defines({ nodeEnv: env.NODE_ENV || (release ? 'production' : 'development'), variant, version: app.version, build: config.build, webEnv: { ...webBuild.webEnvOf(env, site.name || app.name), ...(platform !== 'web' && !weapp && webBuild.appEnvOf(env, site.name || app.name, config.env)) } }),
  ...(testing && flag('slow-shots') && { __SLOW_SHOTS__: 'true' }),
  // a mini program wraps each file in a function whose parameters hide these names: the polyfills are on globalThis
  ...(weapp && Object.fromEntries(require('./weapp').hidden.map((name) => [name, `globalThis.${name}`]))),
  ...Object.fromEntries(args.filter((a) => a.startsWith('--define=')).map((a) => a.slice(9).split('=')).map(([k, ...v]) => [k, JSON.stringify(v.join('='))])),
});

/** a WeChat mini program: lupineNative.weapp.subpackages, each bundled into <name>/index.js (module.exports; loadSubpackage) */
const bundleSubpackages = async () => {
  for (const [name, entry] of require('./weapp').subpackagesOf(config)) {
    const file = await bundle({ entry: path.join(appDir, entry), out: path.join(outDir, name, 'index.js'), platform, release, minify: true, format: 'cjs', define: bundleDefines(true) });
    console.log(`[lupine-native] ${path.relative(process.cwd(), file)} ${(fs.statSync(file).size / 1024).toFixed(1)} KB (subpackage)`);
  }
};

/** the options of the last bundle and what it made (lupine-native dev watches with them) */
let lastBundle = null;
let lastBundleFile = '';
const makeBundle = async () => {
  if (envFile) console.log(`[lupine-native] env: ${path.relative(process.cwd(), envFile)}`);
  await buildMarkdown();
  const web = platform === 'web';
  // mini programs: WeChat, Douyin
  const weapp = platform === 'weapp' || platform === 'douyin' || platform === 'minigame';
  const entry = path.join(appDir, test && !web ? config.entry.test : web ? config.entry.web : config.entry.native);
  // the web entry exports start(container) for the page of a site (lupine-build); here the app is the whole page
  const starter = path.join(outDir, '.start.js');
  if (web) fs.mkdirSync(outDir, { recursive: true });
  if (web) fs.writeFileSync(starter, `import * as app from ${JSON.stringify(entry)};\nif (typeof app.start === 'function') app.start(document.body);\n`);
  // lupine-native dev: what loads new code comes before the app (it still works when the app fails)
  const devStarter = path.join(outDir, '.dev-start.js');
  if (devMode) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(devStarter, `import ${JSON.stringify(path.join(core, 'src/dev.ts'))};\nimport ${JSON.stringify(entry)};\n`);
  }
  const file = await bundle((lastBundle = {
    // a mini program: the runtime of shells/weapp, then the app; app.js is the App of the mini program
    entry: web ? starter : platform === 'minigame' ? require('./minigame').starter(outDir, entry, core) : weapp ? require('./weapp').starter(outDir, entry, core) : devMode ? devStarter : entry,
    out: path.join(outDir, weapp ? 'lupine.js' : 'app.js'),
    platform,
    release,
    compiler: web || weapp ? '' : await compilerOf(),
    engine,
    // debug builds, too, where the engine has no compiler; and hermes.dll has no switch for ES6 block scoping
    bytecode: !weapp && (release || hermesMode === 'source' || platform === 'windows'),
    // HarmonyOS: small packages, the cloud phones take them slowly; a mini program: its main package has 2 MB
    minify: release || platform === 'harmony' || weapp,
    define: bundleDefines(weapp),
    watch: flag('watch'),
    ...(devMode && { prepare: (js) => (devVersion = require('./dev').stamp(js)) }),
  }));
  lastBundleFile = file;
  console.log(`[lupine-native] ${path.relative(process.cwd(), file)} ${(fs.statSync(file).size / 1024).toFixed(1)} KB`);
  if (aot) {
    // the C of the app, which CMake compiles into the program; the shells still read app.hbc, which says only that
    const c = path.join(outDir, 'app.c');
    // in outDir with the name only: no folders of this computer in app.c (as with hermesc in bundle.js)
    execFileSync(await hermes.shermes(), ['-emit-c', '-O', '-g0', '-Xes6-block-scoping', '-w', '-exported-unit=lupine_app', '-o', 'app.c', 'app.js'], { cwd: outDir });
    fs.writeFileSync(file, 'aot');
    console.log(`[lupine-native] ${path.relative(process.cwd(), c)} ${(fs.statSync(c).size / 1048576).toFixed(1)} MB of C`);
  }
  return file;
};

const cmake = (build, defines, generator = [], buildArgs = ['--parallel', option('jobs', '8')], { configureOnly = false } = {}) => {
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
    LUPINE_DEV: devMode ? 'ON' : 'OFF',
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
  if (!configureOnly) sh('cmake', ['--build', build, '--config', 'Release', ...buildArgs], { env: { ...process.env, LUPINE_NO_REBUNDLE: '1' } });
};

// ---- the projects for Xcode and Android Studio (--open), the App Store (--ipa, --upload)

/** this command again, to bundle the JS only (--bundle-only): what Xcode and Android Studio run before a build */
const rebundleCommand = () => [process.execPath, __filename, ...args.filter((a) => !/^--(open|install(=.*)?|in=.*|run|rebuild|no-build|bump|ipa|upload|provision|serial=.*)$/.test(a)), '--bundle-only'];
const shQuote = (a) => `'${String(a).replace(/'/g, `'\\''`)}'`;
const openIn = (what, appName) => {
  console.log(`[lupine-native] ${what}`);
  console.log(
    appName === 'Xcode'
      ? '[lupine-native] made by CMake, and made again by lupine-native builds and --rebuild: what is changed in Xcode is lost (the settings belong in lupineNative of package.json)'
      : `[lupine-native] the app module is the shell in ${path.relative(process.cwd(), shellDir)}: changes to its Kotlin or C++ change lupine.native.core itself`
  );
  if (process.platform !== 'darwin') return console.log(`[lupine-native] open it in ${appName}`);
  if (appName === 'Android Studio' && !fs.existsSync('/Applications/Android Studio.app')) return console.log('[lupine-native] Android Studio is not in /Applications: open the folder in it');
  sh('open', appName === 'Xcode' ? [what] : ['-a', appName, what]);
};

/** --ipa: archive (the project is configured already) and export the .ipa for App Store Connect */
const exportIpa = (project, team) => {
  const name = `${config.name}-${app.version}-${config.build || 1}`;
  const dir = path.join(outDir, 'archive');
  const archive = path.join(dir, `${name}.xcarchive`);
  const exported = path.join(dir, 'export');
  fs.rmSync(archive, { recursive: true, force: true });
  fs.rmSync(exported, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // --provision: Xcode may make what signing needs (a distribution certificate, a profile for the App Store) with the
  // account in its settings
  const provision = flag('provision') ? ['-allowProvisioningUpdates'] : [];
  sh('xcodebuild', ['archive', '-project', project, '-scheme', 'app', '-configuration', 'Release', '-destination', 'generic/platform=iOS', '-archivePath', archive, '-quiet', ...provision], {
    env: { ...process.env, LUPINE_NO_REBUNDLE: '1' },
  });
  // the archive leaves a link (that leads nowhere) where the app of a build goes: builds in Xcode stop at it
  const link = path.join(path.dirname(project), 'Release-iphoneos', `${config.name}.app`);
  if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link);
  const options = path.join(dir, 'ExportOptions.plist');
  const entries = { method: 'app-store-connect', teamID: team, destination: 'export', signingStyle: 'automatic', uploadSymbols: true, manageAppVersionAndBuildNumber: false };
  const value = (v) => (typeof v === 'boolean' ? `<${v}/>` : `<string>${v}</string>`);
  fs.writeFileSync(
    options,
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${Object.entries(entries)
      .map(([k, v]) => `  <key>${k}</key>${value(v)}\n`)
      .join('')}</dict>\n</plist>\n`
  );
  try {
    sh('xcodebuild', ['-exportArchive', '-archivePath', archive, '-exportPath', exported, '-exportOptionsPlist', options, ...provision]);
  } catch (e) {
    if (!provision.length) console.error('[lupine-native] no certificate or profile for the App Store? --provision lets Xcode make them (with the account in Xcode → Settings → Accounts)');
    throw e;
  }
  const ipa = fs.readdirSync(exported).find((f) => f.endsWith('.ipa'));
  if (!ipa) throw new Error(`no .ipa in ${exported}`);
  const result = path.join(outDir, `${name}.ipa`);
  fs.renameSync(path.join(exported, ipa), result);
  console.log(`[lupine-native] version ${app.version}, build ${config.build || 1}: upload it with --upload (upload-ios), or with Transporter`);
  return result;
};

/** --upload: the newest .ipa of --ipa to App Store Connect (then TestFlight), with the API key in dist/cert */
const uploadIpa = () => {
  const certDir = path.resolve(option('cert', path.join('dist', 'cert')));
  let key = null;
  try {
    key = JSON.parse(fs.readFileSync(path.join(certDir, 'appstore.json'), 'utf8'));
  } catch {}
  const p8 = key && key.keyId ? path.join(certDir, `AuthKey_${key.keyId}.p8`) : '';
  if (!key || !key.keyId || !key.issuerId || !fs.existsSync(p8)) {
    console.error(
      [
        `[lupine-native] uploading needs an App Store Connect API key, in ${certDir} (another folder: --cert=<folder>):`,
        '  AuthKey_<KEY_ID>.p8   App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys: +,',
        '                        access App Manager; download the key (it can be downloaded only once)',
        '  appstore.json         {"keyId": "<KEY_ID>", "issuerId": "<Issuer ID, shown above the keys>"}',
        '  (keep them out of git: dist/ is ignored)',
        'Without a key: upload the .ipa with Transporter (free in the Mac App Store), or in Xcode: --open, Product → Archive, Distribute App.',
      ].join('\n')
    );
    process.exit(1);
  }
  const ipas = (fs.existsSync(outDir) ? fs.readdirSync(outDir) : []).filter((f) => f.endsWith('.ipa')).map((f) => path.join(outDir, f));
  ipas.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!ipas.length) throw new Error(`no .ipa in ${path.relative(process.cwd(), outDir)}: build it first (--ipa, build-ios)`);
  console.log(`[lupine-native] uploading ${path.relative(process.cwd(), ipas[0])}`);
  sh('xcrun', ['altool', '--upload-app', '-f', ipas[0], '-t', 'ios', '--api-key', key.keyId, '--api-issuer', key.issuerId, '--p8-file-path', p8]);
  console.log('[lupine-native] uploaded: in App Store Connect → TestFlight once it is processed (some minutes)');
  return ipas[0];
};

/** Android: what goes into the app besides the code: the bundle and the assets */
const androidPackage = (file) => {
  const assets = path.join(outDir, 'package');
  fs.rmSync(assets, { recursive: true, force: true });
  fs.mkdirSync(assets, { recursive: true });
  fs.copyFileSync(file, path.join(assets, path.basename(file)));
  if (fs.existsSync(path.join(outDir, 'assets'))) fs.cpSync(path.join(outDir, 'assets'), path.join(assets, 'assets'), { recursive: true });
  return assets;
};

/** --open: a project for Android Studio around the app module of the shell, with the settings lupine-native passes as -P */
const writeStudio = (dir, properties, sdk) => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const slash = (p) => String(p).replace(/\\/g, '/');
  const kotlin = (v) => JSON.stringify(slash(v)).replace(/\$/g, '\\$');
  fs.cpSync(path.join(shellDir, 'gradle'), path.join(dir, 'gradle'), { recursive: true });
  for (const f of ['gradlew', 'gradlew.bat']) fs.copyFileSync(path.join(shellDir, f), path.join(dir, f));
  fs.chmodSync(path.join(dir, 'gradlew'), 0o755);
  const settings = fs.readFileSync(path.join(shellDir, 'settings.gradle.kts'), 'utf8').replace(/rootProject\.name = .*/, `rootProject.name = ${kotlin(config.name)}`);
  fs.writeFileSync(path.join(dir, 'settings.gradle.kts'), `${settings.trimEnd()}\nproject(":app").projectDir = file(${kotlin(path.join(shellDir, 'app'))})\n`);
  const [cmd, ...rest] = rebundleCommand();
  fs.writeFileSync(
    path.join(dir, 'build.gradle.kts'),
    `${fs.readFileSync(path.join(shellDir, 'build.gradle.kts'), 'utf8').trimEnd()}\n\n` +
      '// made by lupine-native android --open: the JS of the app (and its assets) is bundled again before every build here\n' +
      `val lupineBundle = tasks.register<Exec>("lupineBundle") {\n  workingDir(file(${kotlin(process.cwd())}))\n  commandLine(${[cmd, ...rest].map(kotlin).join(', ')})\n}\n` +
      'subprojects {\n  tasks.matching { it.name == "preBuild" }.configureEach { dependsOn(lupineBundle) }\n}\n'
  );
  // .properties files are read as ISO-8859-1: other characters as \\uXXXX
  const escape = (v) => slash(v).replace(/[^\x20-\x7e]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const own = Object.entries(properties).map(([k, v]) => `${k}=${escape(v)}`).join('\n');
  fs.writeFileSync(path.join(dir, 'gradle.properties'), `${fs.readFileSync(path.join(shellDir, 'gradle.properties'), 'utf8').trimEnd()}\n# lupine-native android --open\n${own}\n`);
  fs.writeFileSync(path.join(dir, 'local.properties'), `sdk.dir=${escape(sdk)}\n`);
};

// A bundle of an earlier build (another of app.js / app.hbc / app.qbc) must not stay in the app.
const removeOldBundles = (...dirs) =>
  dirs.forEach((dir) => {
    // Product → Archive in Xcode leaves the app as a link into its archive folder, which the next build can't write into
    try {
      if (fs.lstatSync(dir).isSymbolicLink()) fs.unlinkSync(dir);
    } catch {}
    ['app.js', 'app.hbc', 'app.qbc'].forEach((f) => fs.rmSync(path.join(dir, f), { force: true }));
  });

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

/**
 * A mini program: the assets that don't fit in its package on a server (--remote-assets=<address>, or remoteAssets of
 * lupineNative.weapp / .douyin); --upload-assets sends them (key: --token-file=<file>, its first line, or
 * LUPINE_ASSETS_TOKEN; never on the command line)
 */
const remoteAssets = async (weapp, own = {}) => {
  const base = option('remote-assets', own.remoteAssets || '');
  weapp.remoteAssets(outDir, base);
  if (!flag('upload-assets')) return;
  if (!base) throw new Error('--upload-assets: where to? --remote-assets=<address> or remoteAssets of lupineNative.weapp');
  const file = option('token-file', '');
  const token = file ? fs.readFileSync(file, 'utf8').split(/\r?\n/)[0].trim() : (process.env.LUPINE_ASSETS_TOKEN || '').trim();
  await weapp.uploadAssets(outDir, base, token);
};

const platforms = {
  // a WeChat mini program: the project for the DevTools (weapp.js); --open, --preview (a QR code), --run (into the
  // WeChat of the phone that is logged in to the DevTools)
  async weapp() {
    const weapp = require('./weapp');
    fs.mkdirSync(outDir, { recursive: true });
    // a test on the phone (--device): its console comes over the local network (the runner of minigame.js)
    const report = option('report', '') || (test && flag('device') ? deviceReport() : '');
    weapp.project({ dir: outDir, config, release, appid: option('appid', ''), test, renderer: option('renderer', ''), vconsole: flag('vconsole'), report: report && require('./minigame').withKey(report) });
    await makeBundle();
    await bundleSubpackages();
    weapp.assets(outDir);
    await remoteAssets(weapp, config.weapp);
    weapp.checkSize(outDir);
    const cli = weapp.cliPath(option('devtools', ''));
    if (flag('open')) weapp.open(cli, outDir);
    if (flag('preview')) weapp.preview(cli, outDir, option('qr', ''));
    if (flag('run')) weapp.autoPreview(cli, outDir);
    return outDir;
  },
  // a Douyin mini program: the same, with its file types; --open: in the Douyin DevTools (their CLI, douyin.js)
  async douyin() {
    const weapp = require('./weapp');
    fs.mkdirSync(outDir, { recursive: true });
    weapp.project({ dir: outDir, config, release, appid: option('appid', config.douyin?.appid || ''), test, vconsole: flag('vconsole'), flavor: 'douyin' });
    weapp.douyinBundle(await makeBundle());
    weapp.assets(outDir, false, 'douyin');
    await remoteAssets(weapp, config.douyin);
    weapp.checkSize(outDir);
    if (flag('open')) await require('./douyin').open(require('./douyin').cliPath(option('douyinide', '')), outDir);
    return outDir;
  },
  // a WeChat mini game: one canvas, everything drawn by the runtime of shells/minigame (minigame.js); --open: in the
  // DevTools (the AppID of a game: --appid=)
  async minigame() {
    const minigame = require('./minigame');
    const weapp = require('./weapp');
    fs.mkdirSync(outDir, { recursive: true });
    minigame.project({ dir: outDir, core, config, release, appid: option('appid', config.minigame?.appid || ''), test, report: option('report', '') || (test && flag('device') ? deviceReport() : '') });
    await makeBundle();
    weapp.assets(outDir, true);
    minigame.checkSize(outDir);
    if (flag('open')) weapp.open(weapp.cliPath(option('devtools', '')), outDir);
    return outDir;
  },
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
    else if (engine === 'hermes') hermesStatic = await hermes.build({ platform: 'macos', arch: process.arch === 'arm64' ? 'arm64' : 'x86_64', aot });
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
    const device = flag('device') || installing || flag('ipa');
    const team = option('team', '') || process.env.LUPINE_TEAM || '';
    const sdk = device ? 'iphoneos' : 'iphonesimulator';
    const build = path.join(outDir, device ? 'build-device' : 'build');
    const project = path.join(build, 'lupine_ios.xcodeproj');
    // what Xcode runs before a build of its own: this command, bundling only
    const rebundle = path.join(outDir, 'rebundle.sh');
    // --open: the project there is opened (Xcode bundles the JS again when it builds); --rebuild: made again
    if (flag('open') && fs.existsSync(project) && fs.existsSync(rebundle) && !flag('rebuild')) return openIn(project, 'Xcode'), project;
    if (flag('ipa') && (!team || !release)) throw new Error('--ipa: --release and --team=<Apple team> (or LUPINE_TEAM)');
    const file = await makeBundle();
    fs.writeFileSync(rebundle, `#!/bin/sh\n# lupine-native: the JS of the app again before a build in Xcode; not when lupine-native builds\n[ -n "$LUPINE_NO_REBUNDLE" ] && exit 0\ncd ${shQuote(process.cwd())} && exec ${rebundleCommand().map(shQuote).join(' ')}\n`);
    removeOldBundles(path.join(build, `Release-${sdk}`, `${config.name}.app`));
    const plugin = await plugins.apple(plugins.load(appDir, config, 'ios'), outDir, config, 'ios');
    const arch = device ? 'arm64' : process.arch === 'arm64' ? 'arm64' : 'x86_64';
    if (prebuilt) await deps.hermesApple();
    else if (engine === 'hermes') hermesStatic = await hermes.build({ platform: 'ios', arch, simulator: !device, aot });
    cmake(
      build,
      { ...plugin, ...(await engineDefines()), ...icons.ios(appDir, config, outDir), LUPINE_BUNDLE: file, LUPINE_TEAM: team, LUPINE_REBUNDLE: rebundle, CMAKE_SYSTEM_NAME: 'iOS', CMAKE_OSX_SYSROOT: sdk, CMAKE_OSX_ARCHITECTURES: arch, CMAKE_OSX_DEPLOYMENT_TARGET: '15.1' },
      ['-G', 'Xcode'],
      ['--', '-sdk', sdk, '-quiet', ...(flag('provision') ? ['-allowProvisioningUpdates'] : []), ...(!device ? ['CODE_SIGN_IDENTITY=-'] : team ? [] : ['CODE_SIGNING_ALLOWED=NO'])],
      // --open, --ipa: only the project (Xcode builds it, or the archive does)
      { configureOnly: flag('open') || flag('ipa') }
    );
    if (flag('open')) return openIn(project, 'Xcode'), project;
    if (flag('ipa')) return exportIpa(project, team);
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
    } else if (engine === 'hermes') hermesStatic = await hermes.build({ platform: 'windows', mingw: mingw && path.resolve(mingw), toolchain: path.join(shellDir, 'mingw.cmake'), arch: !mingw && process.arch === 'arm64' ? 'arm64' : 'x64', aot });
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
    if (release && !test) {
      const files = path.join(outDir, 'files');
      const next = [
        ...(fs.existsSync(files) ? fs.readdirSync(files) : []),
        ...(webview ? ['WebView2Loader.dll'] : []),
        ...(prebuilt ? ['hermes.dll'] : []),
        ...(pack ? [] : ['assets', path.basename(file)]),
      ];
      const zip = handOut(result, next);
      if (zip) console.log(`[lupine-native] to hand out: ${zip} (${config.name}.exe needs ${next.join(', ')} next to it)`);
    }
    if (flag('run')) sh(...(process.platform === 'win32' ? [result, []] : [require('./wine').program(), [result], { env: require('./wine').environment() }]));
    return result;
  },

  // HarmonyOS: an hvigor project (shells/harmony) in <out>/project, built into an .hap (--bundle: an .app for AppGallery Connect). Signing: the sign-config.json5 that
  // DevEco Studio writes (Project Structure, Signing Configs) for the bundle name, from lupineNative.harmony.signing,
  // --signing=<file>, --signing=debug|release or dist/cert/harmony (harmony-sign.js); its passwords are encrypted with the folder "material" beside the key.
  async harmony() {
    const deveco = doctor.deveco();
    const file = await makeBundle();
    const project = path.join(outDir, 'project');
    fs.mkdirSync(project, { recursive: true });
    // the template again; what hvigor keeps (build, oh_modules, .hvigor) stays
    fs.cpSync(shellDir, project, { recursive: true });
    const write = (name, text) => {
      fs.mkdirSync(path.dirname(path.join(project, name)), { recursive: true });
      // files (Buffer) as they are, objects as JSON
      fs.writeFileSync(path.join(project, name), typeof text === 'string' || Buffer.isBuffer(text) ? text : JSON.stringify(text, null, 2) + '\n');
    };
    // the plugins: their ArkTS, ohpm packages, schemes of other apps, permissions
    const plugin = plugins.harmony(plugins.load(appDir, config, 'harmony'), project);
    write('entry/oh-package.json5', { name: 'entry', version: '1.0.0', description: '', main: '', author: '', license: '', dependencies: { 'libentry.so': 'file:./src/main/cpp/types/libentry', ...plugin.dependencies } });
    // the app and its files: raw files
    const raw = path.join(project, 'entry/src/main/resources/rawfile');
    fs.rmSync(raw, { recursive: true, force: true });
    fs.mkdirSync(raw, { recursive: true });
    // packed: the files of a package aren't (they are mapped)
    fs.writeFileSync(path.join(raw, `${path.basename(file)}.gz`), require('zlib').gzipSync(fs.readFileSync(file), { level: 9 }));
    if (fs.existsSync(path.join(outDir, 'assets'))) fs.cpSync(path.join(outDir, 'assets'), path.join(raw, 'assets'), { recursive: true });
    const label = config.title || config.name;
    write('AppScope/app.json5', { app: { bundleName: config.id, vendor: config.vendor || 'lupine', versionCode: Number(config.build || 1), versionName: app.version || '1.0.0', icon: '$media:layered_image', label: '$string:app_name' } });
    write('AppScope/resources/base/element/string.json', { string: [{ name: 'app_name', value: label }] });
    const images = icons.harmony(appDir, config);
    for (const dir of ['AppScope/resources/base/media', 'entry/src/main/resources/base/media']) {
      for (const [name, data] of Object.entries(images.files)) write(`${dir}/${name}`, data);
      write(`${dir}/layered_image.json`, { 'layered-image': { background: '$media:background', foreground: '$media:foreground' } });
    }
    // what the app may use; the user is asked for some (requestPermission), with a reason
    const permissions = plugins.harmonyPermissions(config);
    const reasons = permissions.filter((p) => p.reason).map((p) => ({ name: `reason_${p.name.split('.').pop().toLowerCase()}`, value: p.reason }));
    write('entry/src/main/resources/base/element/string.json', { string: [{ name: 'module_desc', value: label }, { name: 'app_label', value: label }, ...reasons] });
    write('entry/src/main/resources/base/element/color.json', { color: [{ name: 'start_window_background', value: images.background }] });
    const schemes = [...new Set([...(config.harmony?.querySchemes || []), ...plugin.querySchemes])].slice(0, 50);
    write('entry/src/main/module.json5', {
      module: {
        name: 'entry',
        type: 'entry',
        description: '$string:module_desc',
        mainElement: 'EntryAbility',
        deviceTypes: config.harmony?.deviceTypes || ['phone', 'tablet', '2in1'],
        deliveryWithInstall: true,
        installationFree: false,
        compressNativeLibs: true,
        pages: '$profile:main_pages',
        // the schemes of other apps that canOpenURL() may ask for (WeChat: weixin), at most 50
        ...(schemes.length && { querySchemes: schemes }),
        // client_id of AppGallery Connect (Push Kit, Account Kit): from a plugin, or lupineNative.harmony.clientId
        ...((plugin.metadata.length || config.harmony?.clientId) && { metadata: [...(config.harmony?.clientId ? [{ name: 'client_id', value: String(config.harmony.clientId) }] : []), ...plugin.metadata.filter((m) => !(config.harmony?.clientId && m.name === 'client_id'))] }),
        requestPermissions: [
          { name: 'ohos.permission.INTERNET' },
          // networkState()
          { name: 'ohos.permission.GET_NETWORK_INFO' },
          // vibrate(), haptics(), print()
          { name: 'ohos.permission.VIBRATE' },
          { name: 'ohos.permission.PRINT' },
          ...[...new Set(plugin.permissions)].filter((p) => !permissions.some((q) => q.name === `ohos.permission.${p}`)).map((p) => ({ name: `ohos.permission.${p}` })),
          ...permissions.map((p) => (p.reason ? { name: p.name, reason: `$string:reason_${p.name.split('.').pop().toLowerCase()}`, usedScene: { abilities: ['EntryAbility'], when: 'inuse' } } : { name: p.name })),
        ],
        abilities: [
          {
            name: 'EntryAbility',
            srcEntry: './ets/entryability/EntryAbility.ets',
            description: '$string:module_desc',
            icon: '$media:layered_image',
            label: '$string:app_label',
            startWindowIcon: '$media:startIcon',
            startWindowBackground: '$color:start_window_background',
            exported: true,
            ...((config.permissions || []).includes('backgroundAudio') && { backgroundModes: ['audioPlayback'] }),
            skills: [{ entities: ['entity.system.home'], actions: ['ohos.want.action.home'] }],
          },
        ],
      },
    });
    // signing: without it an unsigned .hap (only for an emulator)
    const signing = harmonySign.find({ wanted: option('signing', ''), own: config.harmony?.signing && path.resolve(appDir, config.harmony.signing) });
    fs.rmSync(path.join(project, '.sign'), { recursive: true, force: true });
    if (signing) {
      fs.mkdirSync(path.join(project, '.sign'), { recursive: true });
      fs.writeFileSync(path.join(project, '.sign/sign-config.json5'), harmonySign.read(signing, config.id));
    }
    // compile with the newest SDK, run on API 15 (HarmonyOS 5.0.3) and newer
    const target = (deveco.sdkVersion.split('.').slice(0, 3).join('.')) || '26.0.1';
    write('build-profile.json5', {
      app: {
        products: [{ name: 'default', ...(signing && { signingConfig: 'default' }), targetSdkVersion: target, compatibleSdkVersion: config.harmony?.compatibleSdkVersion || '5.0.3(15)', runtimeOS: 'HarmonyOS', buildOption: { strictMode: { caseSensitiveCheck: true, useNormalizedOHMUrl: true } } }],
        buildModeSet: [{ name: 'debug' }, { name: 'release' }],
      },
      modules: [{ name: 'entry', srcPath: './entry', targets: [{ name: 'default', applyToProducts: ['default'] }] }],
    });
    const defines = await engineDefines();
    const cmakeArgs = {
      LUPINE_CORE: core,
      LUPINE_ENGINE: defines.LUPINE_ENGINE,
      QUICKJS: defines.QUICKJS,
      LUPINE_TESTING: test ? 'ON' : 'OFF',
      LUPINE_APP_MODULES: config.modules ? path.join(appDir, config.modules) : '',
      LUPINE_PLUGIN_CPP: plugins.cpp(plugins.load(appDir, config, 'harmony'), outDir),
    };
    // --abis: arm64-v8a for phones (the cloud phones of AppGallery Connect), x86_64 for the emulator on a PC
    const abis = option('abis', config.harmony?.abis || 'arm64-v8a').split(',');
    write('entry/build-profile.json5', {
      apiType: 'stageMode',
      buildOption: {
        externalNativeOptions: { path: './src/main/cpp/CMakeLists.txt', arguments: Object.entries(cmakeArgs).map(([k, v]) => `-D${k}=${v}`).join(' '), cppFlags: '', abiFilters: abis },
        // a package of a plugin may bring its own libc++_shared.so (ohpm @ohos/onnxruntime), and libraries of other ABIs
        nativeLib: { filter: { pickFirsts: ['**/libc++_shared.so'], excludes: ['armeabi-v7a', 'arm64-v8a', 'x86_64'].filter((abi) => !abis.includes(abi)).map((abi) => `**/${abi}/*.so`) } },
      },
      buildOptionSet: [{ name: 'release', nativeLib: { debugSymbol: { strip: true, exclude: [] } } }],
      targets: [{ name: 'default' }],
    });
    const env = { ...process.env, DEVECO_SDK_HOME: deveco.sdk, PATH: [path.dirname(deveco.node), path.dirname(deveco.ohpm), path.dirname(deveco.hvigorw), process.env.PATH].join(path.delimiter) };
    // ohpm install again when the packages of the plugins change
    const stamp = path.join(project, 'oh_modules/.lupine-dependencies');
    const wanted = JSON.stringify(plugin.dependencies);
    if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== wanted) {
      sh(deveco.ohpm, ['install'], { cwd: project, env });
      fs.mkdirSync(path.dirname(stamp), { recursive: true });
      fs.writeFileSync(stamp, wanted);
    }
    // --bundle: the .app of the whole project, what AppGallery Connect takes (a release, signed with the release certificate
    // and profile of the app; its testing (邀请测试) and the store install it on phones)
    if (flag('bundle')) {
      sh(deveco.hvigorw, ['assembleApp', '--mode', 'project', '-p', 'product=default', '-p', 'buildMode=release', '--no-daemon'], { cwd: project, env });
      const outputs = path.join(project, 'build/outputs/default');
      const built = (fs.existsSync(outputs) ? fs.readdirSync(outputs) : []).find((f) => f.endsWith(signing ? '-signed.app' : '-unsigned.app'));
      if (!built) throw new Error(`no .app in ${path.relative(process.cwd(), outputs)}`);
      const result = path.join(outDir, `${config.name}-${app.version || '1.0.0'}.app`);
      fs.copyFileSync(path.join(outputs, built), result);
      console.log(
        signing
          ? `[lupine-native] version ${app.version}, build ${config.build || 1}: upload it in AppGallery Connect (版本信息 → 软件包, or 应用测试 → 邀请测试)`
          : '[lupine-native] not signed: AppGallery Connect takes a .app signed with the release certificate and profile of the app (--signing=<sign-config.json5 of DevEco Studio>, lupineNative.harmony.signing)'
      );
      return result;
    }
    sh(deveco.hvigorw, ['assembleHap', '--mode', 'module', '-p', 'product=default', '-p', `buildMode=${release || test ? 'release' : 'debug'}`, '--no-daemon'], { cwd: project, env });
    const outputs = path.join(project, 'entry/build/default/outputs/default');
    const result = path.join(outputs, signing ? 'entry-default-signed.hap' : 'entry-default-unsigned.hap');
    if (!fs.existsSync(result)) throw new Error(`no ${path.relative(process.cwd(), result)}`);
    return result;
  },

  async android() {
    // --open: the project there is opened (Android Studio bundles the JS again when it builds); --rebuild: made again
    const studio = path.join(outDir, 'studio');
    if (flag('open') && fs.existsSync(path.join(studio, 'settings.gradle.kts')) && !flag('rebuild')) return openIn(studio, 'Android Studio'), studio;
    const file = await makeBundle();
    const assets = androidPackage(file);
    const plugin = plugins.android(plugins.load(appDir, config, 'android'), outDir, config, !release);
    const permissions = plugins.androidPermissions(config).map((p) => `  <uses-permission android:name="android.permission.${p}" />\n`).join('');
    const manifest = path.join(outDir, 'AndroidManifest.xml');
    fs.writeFileSync(manifest, `<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n${permissions}${plugin.manifest.root}  <application${plugin.manifest.attributes}>${plugins.androidApplication(config)}${plugin.manifest.application}</application>\n</manifest>\n`);
    const sdk = doctor.androidSdk();
    const abis = option('abis', 'arm64-v8a,x86_64');
    if (engine === 'hermes' && !prebuilt) for (const arch of abis.split(',')) hermesStatic = (await hermes.build({ platform: 'android', arch, sdk, aot })).replace(`-${arch}-`, '-@ABI@-');
    const type = release ? 'Release' : 'Debug';
    const images = icons.android(appDir, config, outDir);
    const properties = {
      lupineCore: core,
      lupineHermes: prebuilt ? (await deps.hermes()).version : '',
      lupineJsi: prebuilt ? await deps.jsi() : '',
      lupineHermesStatic: hermesStatic,
      // --engine=quickjs: QuickJS-ng from its source instead of Hermes
      lupineEngine: engine === 'quickjs' ? 'quickjs' : 'jsi',
      lupineQuickjs: engine === 'quickjs' ? (await deps.quickjs()).dir : '',
      lupineAot: aot ? path.join(outDir, 'app.c') : '',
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
      lupineDependencies: [
        ...plugin.dependencies,
        ...(fs.readFileSync(file).includes('camera.view') ? ['com.google.zxing:core:3.5.3'] : []),
        ...(fs.readFileSync(file).includes('webview') ? ['androidx.webkit:webkit:1.12.1'] : []),
      ].join(','),
      lupineModules: config.modules ? path.join(appDir, config.modules) : '',
      lupinePluginCpp: plugins.cpp(plugins.load(appDir, config, 'android'), outDir),
      lupineTesting: test ? 'ON' : 'OFF',
      lupineDev: devMode ? 'ON' : 'OFF',
      lupineAbis: abis,
    };
    if (flag('open')) {
      writeStudio(studio, properties, sdk);
      openIn(studio, 'Android Studio');
      return studio;
    }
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
    const current = () => made && tests.upToDate(made.result, core, platform);
    // tests on several phones at the same time: one of them builds it, the others wait
    const free = current() ? null : await hermes.lock(`${shell}.lock`);
    if (free && fs.existsSync(note)) made = JSON.parse(fs.readFileSync(note, 'utf8'));
    if (!current()) {
      outDir = shell;
      made = { result: await platforms[platform](), id };
      fs.writeFileSync(note, JSON.stringify(made));
      outDir = own;
    }
    free?.();
    outDir = path.join(own, 'test');
    result = tests.swap(platform, made.result, await makeBundle(), outDir, config, sdk);
    if (platform !== 'macos') id = made.id;
  } else result = await platforms[platform]();
  if (platform === 'android') reverseLocalServer(adbPath(), option('serial', ''));
  // weapp: outside the project, the DevTools would compile it again for each picture
  const testOut = platform === 'weapp' || platform === 'douyin' || platform === 'minigame' ? `${outDir}-test-run` : path.join(outDir, 'test-run');
  const outcome = platform === 'minigame' || (platform === 'weapp' && flag('device')) ? await require('./minigame').runTest({ cli: require('./weapp').cliPath(option('devtools', '')), dir: result, out: testOut, seconds: Number(option('seconds', '300')), device: flag('device'), local: !flag('device') || onlyHere, adb: platform === 'weapp' && fs.existsSync(adbPath()) ? adbPath() : '' }) : platform === 'weapp' ? await require('./weapp').runTest({ cli: require('./weapp').cliPath(option('devtools', '')), dir: result, out: testOut, seconds: Number(option('seconds', '300')) }) : platform === 'douyin' ? await require('./douyin').runTest({ cli: require('./douyin').cliPath(option('douyinide', '')), dir: result, out: testOut, seconds: Number(option('seconds', '300')) }) : await tests.run({ platform, device: flag('device'), serial: option('serial', ''), result, id, sdk, out: testOut, seconds: Number(option('seconds', '300')), vm: option('vm', ''), size, variables: Object.fromEntries(args.filter((x) => x.startsWith('--env=')).map((x) => x.slice(6).split('='))) });
  tests.show(outcome);
  console.log(`[lupine-native] ${path.relative(process.cwd(), testOut)}`);
  process.exit(outcome.failed ? 1 : 0);
};

// lupine-native dev <platform>: the app with what loads new code, installed and started; then each change of a source
// is bundled and goes to the dev server of the app, which tells the app (see dev.js)
const runDev = async () => {
  const devTools = require('./dev');
  if (!['macos', 'ios', 'android', 'windows'].includes(platform)) throw new Error('dev: macos, ios, android or windows');
  if (release || aot) throw new Error('dev: not with --release or --aot');
  const port = Number(option('port', env.HTTP_PORT || ''));
  if (!port) throw new Error(`dev: the port of the dev server of the app: HTTP_PORT in ${envFile ? path.relative(process.cwd(), envFile) : 'its env file'}, or --port=`);
  if (!env.DEV_TOKEN) throw new Error('dev: the dev server takes builds only with DEV_TOKEN in the env file (as lupine-build needs it)');
  const server = devTools.connect({ port, token: require('crypto').createHash('sha256').update(env.DEV_TOKEN).digest('hex'), key: platform });
  const device = platform === 'ios' && flag('device');
  if (device && !option('team', '') && !process.env.LUPINE_TEAM) throw new Error('dev ios --device: --team=<Apple team> (or LUPINE_TEAM), a device takes only signed apps');
  const adb = platform === 'android' ? adbPath() : '';
  if (platform === 'android' || device) {
    target = await installer.chooseDevice(platform, adb, option('serial', ''));
    console.log(`[lupine-native] device: ${target.name}`);
  }
  // Android through adb reverse (also when the Wi-Fi keeps devices apart); an iPhone: in the local network or through its
  // USB cable (the app tries every address of this computer); the rest here
  let host = option('host', '');
  if (!host && platform === 'android') {
    devTools.reverse(adb, target.id, port);
    host = '127.0.0.1';
  }
  const hosts = host ? host.split(',') : device ? devTools.addresses() : ['127.0.0.1'];
  devServer = hosts.map((h) => `http://${h.trim()}:${port}`).join(',');
  console.log(`[lupine-native] dev: ${config.id} loads new code from ${devServer.split(',').join(' or ')}`);

  const result = await platforms[platform]();
  console.log(`[lupine-native] built: ${installer.describe(result, false)}`);
  const assetsDir = path.join(outDir, 'assets');
  const installed = JSON.stringify(devTools.assetList(assetsDir));
  let version = devVersion;
  server.build(lastBundleFile, version);
  if (platform === 'macos') devTools.background(path.join(result, 'Contents/MacOS', config.name), []);
  else if (platform === 'windows') {
    const wine = require('./wine');
    if (process.platform === 'win32') devTools.background(result, []);
    else devTools.background(wine.program(), [result], { env: wine.environment() });
  } else if (platform === 'ios' && !device) {
    const simulator = option('simulator', 'booted');
    if (simulator === 'booted') doctor.bootSimulator();
    sh('xcrun', ['simctl', 'install', simulator, result]);
    devTools.background('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', simulator, config.id]);
  } else {
    installer.install(platform, { adb, device: target, result, id: config.id, run: false, sh });
    if (platform === 'ios') devTools.background('xcrun', ['devicectl', 'device', 'process', 'launch', '--console', '--terminate-existing', '--device', target.id, config.id]);
    else {
      sh(adb, ['-s', target.id, 'shell', 'am', 'start', '-S', '-n', `${config.id}/com.uuware.lupine.MainActivity`]);
      let pid = '';
      for (let i = 0; i < 30 && !pid; i++) {
        pid = require('child_process').spawnSync(adb, ['-s', target.id, 'shell', 'pidof', config.id], { encoding: 'utf8' }).stdout.trim().split(/\s+/)[0];
        if (!pid) execFileSync('sleep', ['0.1']);
      }
      devTools.background(adb, ['-s', target.id, 'logcat', ...(pid ? [`--pid=${pid}`] : ['-T', '1']), '-s', 'lupine']);
    }
  }

  let failed = false;
  await bundle({
    ...lastBundle,
    watch: true,
    onRebuild: (file, errors, times) => {
      if (errors) {
        console.error(`[lupine-native] dev: the build failed\n${errors}`);
        server.error(errors);
        failed = true;
        return;
      }
      if (failed) server.error('');
      failed = false;
      // the same code (the first build of the watch, a change that isn't in the app): nothing to load
      if (devVersion === version) return;
      version = devVersion;
      if (JSON.stringify(devTools.assetList(assetsDir)) !== installed) console.warn('[lupine-native] dev: files that the app imports (assets) have changed: they come with a new installation (lupine-native dev again)');
      // the JavaScript itself (QuickJS in debug builds): no compiler ran
      const compiler = path.basename(lastBundle.compiler || 'compiler').replace(/\.exe$/, '');
      server.build(file, version, times && `esbuild ${times.bundle} ms${file.endsWith('.js') ? '' : `, ${compiler} ${times.compile} ms`}`);
    },
  });
  console.log('[lupine-native] dev: waiting for changes (Ctrl+C ends it)');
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
        'usage: lupine-native <web|macos|ios|android|windows|harmony|weapp|douyin|minigame> [--app=dir] [--run] [--release] [--test]',
        '       lupine-native <android|ios> --install [--serial=<id or name>] [--rebuild|--no-build] [--run]: onto a connected phone',
        '       lupine-native test <macos|ios|android|windows|weapp|douyin|minigame> [--app=dir]: the tests of the app (weapp, minigame --device: in the WeChat of the phone)',
        '       lupine-native dev <macos|ios|android|windows> [--app=dir] [--device --team=]: hot reload, new code from the dev server of the app (lupine-build --dev=1)',
        '       lupine-native weapp [--open|--preview|--run] [--appid=]: a WeChat mini program, in the WeChat DevTools; douyin [--open]: Douyin',
        '         --remote-assets=<address> [--upload-assets --token-file=<file>]: what does not fit in its 2 MB on a server',
        '       lupine-native minigame [--open] [--appid=]: a WeChat mini game (everything drawn on its canvas)',
        '       lupine-native bump [--app=dir]: the next version (Android and iOS: the same version and build)',
        '       lupine-native icons [--app=dir] [--out=folder]: the icons of the site (web/assets) from lupineNative.icon',
        '       lupine-native <ios|android> --open: the project in Xcode / Android Studio',
        '       lupine-native ios --ipa --release --device --team=<team>: archive and .ipa for the App Store; --upload: to App Store Connect',
        '       lupine-native harmony --release --bundle [--signing=<file>|debug|release]: the .app for AppGallery Connect (HarmonyOS)',
        '       --aot (experimental): the JavaScript as machine code (Static Hermes) instead of bytecode',
        '       lupine-native devices: the connected phones and tablets',
        '       lupine-native doctor [platform]: what is missing on this computer',
        '       lupine-native docker <android|windows|web> ...: in a container, without the tools here',
      ].join('\n')
    );
    process.exit(2);
  }
  // --bundle-only: the JS (and the assets) again, for Xcode and Android Studio before their builds (see --open)
  if (flag('bundle-only')) {
    const file = await makeBundle();
    if (platform === 'android') androidPackage(file);
    return;
  }
  if ((flag('open') && !['ios', 'android', 'weapp', 'douyin', 'minigame'].includes(platform)) || ((flag('ipa') || flag('upload')) && platform !== 'ios')) throw new Error('--open: ios or android; --ipa, --upload: ios');
  doctor.check(platform, { source: hermesMode === 'source', run: (flag('run') || installing || testing) && !option('vm', '') });
  // --upload: nothing is built
  if (flag('upload')) return uploadIpa();
  if (testing) return runTest();
  if (devMode) return runDev();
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
  // where the build is (the whole path: it is looked for)
  console.log(`[lupine-native] built: ${installer.describe(result, false)}`);
})().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
