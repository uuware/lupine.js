// What a platform needs on this computer: before a build, and all of it with `lupine-native doctor [platform]`.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

exports.ndkVersion = '27.1.12297006'; // as in shells/android/app/build.gradle.kts

const read = (cmd, args, options) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim() || 'ok';
  } catch (e) {
    // some write their version to the other stream and end with an error
    return e.code === 'ENOENT' ? '' : `${e.stdout || ''}${e.stderr || ''}`.trim();
  }
};
const exists = (file) => file && fs.existsSync(file);

exports.androidSdk = () => {
  const home = os.homedir();
  return [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, path.join(home, 'Library/Android/sdk'), path.join(home, 'Android/Sdk'), path.join(home, 'AppData/Local/Android/Sdk')].find(exists) || '';
};

/** CMake and Ninja of the Android SDK, which need no installation of their own */
exports.androidTools = (sdk) => {
  const dir = path.join(sdk, 'cmake');
  const exe = process.platform === 'win32' ? '.exe' : '';
  const versions = exists(dir) ? fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })) : [];
  const bin = versions.map((v) => path.join(dir, v, 'bin')).find((d) => exists(path.join(d, `cmake${exe}`)) && exists(path.join(d, `ninja${exe}`)));
  return bin ? { cmake: path.join(bin, `cmake${exe}`), ninja: path.join(bin, `ninja${exe}`) } : null;
};

const javaVersion = (java) => Number(/version "(\d+)/.exec(`${read(java, ['-version'])}${read(java, ['--version'])}`)?.[1] || /openjdk (\d+)/i.exec(read(java, ['--version']))?.[1] || 0);

/** the folder of a JDK 17 or newer: JAVA_HOME, or the one of Android Studio; '': java is in the path; null: there is none */
exports.javaHome = () => {
  const exe = process.platform === 'win32' ? 'bin/java.exe' : 'bin/java';
  const studio = { darwin: '/Applications/Android Studio.app/Contents/jbr/Contents/Home', win32: 'C:/Program Files/Android/Android Studio/jbr' }[process.platform] || '/opt/android-studio/jbr';
  if (process.env.JAVA_HOME && javaVersion(path.join(process.env.JAVA_HOME, exe)) >= 17) return process.env.JAVA_HOME;
  if (javaVersion('java') >= 17) return '';
  return exists(path.join(studio, exe)) ? studio : null;
};

const wine = () => ['wine64', 'wine'].find((w) => /^wine/i.test(read(w, ['--version'])));
exports.wine = wine;

const install = (mac, windows, linux) => ({ darwin: mac, win32: windows }[process.platform] || linux);

const node = () => ({ name: 'Node.js 20+', found: Number(process.versions.node.split('.')[0]) >= 20 && process.versions.node, help: 'https://nodejs.org' });
const git = () => ({ name: 'git', found: read('git', ['--version']).replace('git version ', ''), help: install('xcode-select --install', 'winget install Git.Git', 'sudo apt install git') });
const cmake = () => {
  const version = /version (\d+)\.(\d+)\S*/.exec(read('cmake', ['--version']));
  const fits = version && (Number(version[1]) > 3 || Number(version[2]) >= 22);
  return { name: 'CMake 3.22+', found: fits && version[0].slice(8), help: install('brew install cmake  (or https://cmake.org/download, then `sudo /Applications/CMake.app/Contents/bin/cmake-gui --install`)', 'winget install Kitware.CMake', 'sudo apt install cmake') };
};
const mac = () => ({ name: 'a Mac', found: process.platform === 'darwin' && `macOS ${read('sw_vers', ['-productVersion'])}`, help: 'Apple lets its platforms be built on a Mac only' });
const tools = () => ({ name: 'command line tools of Xcode', found: process.platform === 'darwin' && read('xcode-select', ['-p']), help: 'xcode-select --install' });
const xcode = () => {
  const version = process.platform === 'darwin' && /^Xcode (\S+)/.exec(read('xcodebuild', ['-version']));
  return { name: 'Xcode', found: version && version[1], help: 'install it from the App Store, then: sudo xcode-select -s /Applications/Xcode.app && sudo xcodebuild -license accept' };
};
const unzip = () => ({ name: 'unzip', found: read('unzip', ['-v']).split('\n')[0], help: 'sudo apt install unzip' });

const android = () => {
  const sdk = exports.androidSdk();
  const ndk = path.join(sdk, 'ndk', exports.ndkVersion);
  const java = exports.javaHome();
  const manager = `${sdk ? path.join(sdk, 'cmdline-tools/latest/bin/sdkmanager') : 'sdkmanager'}${process.platform === 'win32' ? '.bat' : ''}`;
  return [
    { name: 'Android SDK', found: sdk, help: 'install Android Studio (https://developer.android.com/studio), or set ANDROID_HOME' },
    { name: `Android NDK ${exports.ndkVersion}`, found: sdk && exists(ndk) && ndk, help: `"${manager}" "ndk;${exports.ndkVersion}" "cmake;3.22.1" "platforms;android-36"\n(or in Android Studio: Settings, Android SDK, SDK Tools, Show Package Details)` },
    { name: 'JDK 17+', found: java !== null && (java || 'java'), help: 'Android Studio has one; or https://adoptium.net' },
    ...(sdk && exports.androidTools(sdk) ? [] : [cmake()]),
  ];
};

/** DevEco Studio (HarmonyOS): its SDK and the tools it brings (node, ohpm, hvigor, hdc); null: not there */
exports.deveco = () => {
  const home = [
    process.env.DEVECO_HOME,
    process.env.DEVECO_SDK_HOME && path.dirname(process.env.DEVECO_SDK_HOME),
    '/Applications/DevEco-Studio.app/Contents',
    'C:/Program Files/Huawei/DevEco Studio',
    path.join(os.homedir(), 'deveco-studio'),
  ].find((d) => exists(d) && exists(path.join(d, 'sdk')));
  if (!home) return null;
  const sdk = process.env.DEVECO_SDK_HOME || path.join(home, 'sdk');
  const exe = process.platform === 'win32' ? '.exe' : '';
  const bin = (dir, name) => path.join(home, 'tools', dir, 'bin', `${name}${process.platform === 'win32' ? '.bat' : ''}`);
  const openharmony = path.join(sdk, 'default/openharmony');
  const sdkVersion = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(sdk, 'default/sdk-pkg.json'), 'utf8')).data.version;
    } catch {
      return '';
    }
  })();
  return {
    home,
    sdk,
    sdkVersion,
    node: path.join(home, 'tools/node', process.platform === 'win32' ? 'node.exe' : 'bin/node'),
    ohpm: bin('ohpm', 'ohpm'),
    hvigorw: bin('hvigor', 'hvigorw'),
    hdc: path.join(openharmony, 'toolchains', `hdc${exe}`),
    toolchain: path.join(openharmony, 'native/build/cmake/ohos.toolchain.cmake'),
  };
};

const harmony = () => {
  const d = exports.deveco();
  return [
    { name: 'DevEco Studio', found: d && `${d.home}${d.sdkVersion ? ` (SDK ${d.sdkVersion})` : ''}`, help: 'https://developer.huawei.com/consumer/cn/deveco-studio/ (or set DEVECO_HOME to its folder with sdk/ and tools/)' },
    { name: 'hvigor, ohpm and the native SDK of DevEco', found: d && [d.hvigorw, d.ohpm, d.toolchain].every(exists) && d.hvigorw, help: 'install the HarmonyOS SDK in DevEco Studio (Settings, SDK)' },
  ];
};

const visualStudio = () => {
  const files = process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)';
  const vswhere = path.join(files, 'Microsoft Visual Studio/Installer/vswhere.exe');
  const list = exists(vswhere) ? JSON.parse(read(vswhere, ['-all', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-format', 'json', '-utf8']) || '[]') : [];
  const complete = list.find((v) => v.isComplete);
  const sdk = exists(path.join(files, 'Windows Kits/10/Include'));
  return {
    name: 'Visual Studio with C++ and the Windows SDK',
    found: sdk && complete && complete.displayName,
    help: list.length
      ? `${list[0].displayName} is there, but not all of it: open "Visual Studio Installer" and repair it, with the workload "Desktop development with C++"`
      : 'winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"',
  };
};

/** Starts a simulator when none is: the newest iPhone. */
exports.bootSimulator = () => {
  const devices = () => Object.entries(JSON.parse(read('xcrun', ['simctl', 'list', 'devices', 'available', '--json'])).devices).filter(([runtime]) => /iOS/.test(runtime)).sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true })).flatMap(([, list]) => list);
  const list = devices();
  if (list.some((d) => d.state === 'Booted')) return;
  const phone = list.find((d) => /^iPhone/.test(d.name)) || list[0];
  if (!phone) throw new Error('no iOS simulator: Xcode, Settings, Components (or: xcodebuild -downloadPlatform iOS)');
  console.log(`[lupine-native] starting the simulator ${phone.name}`);
  execFileSync('xcrun', ['simctl', 'bootstatus', phone.udid, '-b'], { stdio: 'ignore' });
  execFileSync('open', ['-a', 'Simulator']);
};

/** platform: what must be there; `run`: what only --run needs; git: Hermes is built here */
const needs = {
  web: () => [],
  macos: () => [mac(), tools(), cmake()],
  ios: () => [mac(), xcode(), cmake()],
  android: () => android(),
  windows: () => [...(process.platform === 'win32' ? [visualStudio()] : process.platform === 'linux' ? [unzip()] : []), cmake()],
  harmony: () => harmony(),
  weapp: () => {
    const cli = require('./weapp').cliPath();
    let automator = '';
    try {
      automator = path.dirname(require.resolve('miniprogram-automator/package.json', { paths: [process.cwd(), __dirname] }));
    } catch {}
    return [
      { name: 'WeChat DevTools', found: cli, help: 'https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html (then Settings → Security → Service port: on)' },
      { name: 'miniprogram-automator (tests only)', found: automator || 'not needed for builds', help: 'npm i -D miniprogram-automator' },
    ];
  },
};

/** Throws what is missing for a build. */
exports.check = (platform, { source, run } = {}) => {
  const list = [node(), ...(needs[platform] ? needs[platform]() : []), ...(source && !['web', 'weapp'].includes(platform) ? [git()] : [])];
  if (run && platform === 'windows' && process.platform !== 'win32') list.push({ name: 'Wine', found: wine(), help: install('brew install --cask wine-stable', '', 'sudo apt install wine') });
  const missing = list.filter((l) => !l.found);
  if (missing.length) throw new Error(`[lupine-native] ${platform}: not found on this computer (see \`lupine-native doctor\`)\n${missing.map((m) => `  ${m.name}\n    ${m.help.replace(/\n/g, '\n    ')}`).join('\n')}`);
};

/** `lupine-native doctor [platform]` @returns whether everything is there */
exports.show = async (platform) => {
  const deps = require('./deps');
  let complete = true;
  for (const name of platform ? [platform] : Object.keys(needs)) {
    if (['macos', 'ios'].includes(name) && process.platform !== 'darwin') {
      console.log(`\n--  ${name}: on a Mac only`);
      continue;
    }
    if (!needs[name]) throw new Error(`doctor: ${Object.keys(needs).join(', ')}`);
    const list = [node(), ...needs[name](), ...(['web', 'weapp'].includes(name) ? [] : [git()])];
    const fits = list.every((l) => l.found);
    console.log(`\n${fits ? 'ok  ' : '--  '}${name}`);
    for (const l of list) {
      console.log(`    ${l.found ? `ok  ${l.name}  ${l.found}` : `--  ${l.name}`}`);
      if (!l.found) console.log(`          ${l.help.replace(/\n/g, '\n          ')}`);
    }
    if (name === 'windows' && process.platform !== 'win32') {
      console.log(`    ok  llvm-mingw  ${deps.llvmMingwDir() || 'downloaded with the first build (about 100 MB)'}`);
      console.log(`    ${wine() ? `ok  Wine  ${read(wine(), ['--version'])}` : '--  Wine, only to run it here'}`);
    }
    if (!fits) complete = false;
  }
  const docker = process.platform !== 'win32' && read('docker', ['info', '--format', '{{.ServerVersion}}']);
  console.log(`\n${docker && /^\d/.test(docker) ? `ok  Docker ${docker}: \`lupine-native docker android ...\` builds Android and Windows without the tools above` : '--  Docker (optional): with it `lupine-native docker android ...` needs none of the tools above'}`);
  console.log(`\nengines and tools that are downloaded or built here: ${deps.root}`);
  return complete;
};
