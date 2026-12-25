// Downloads engines and tools. Android gets a prebuilt Hermes through Gradle.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// In this repository .deps (not in git). Where npm has installed this package, its folder doesn't last: a folder for all
// projects of the user (LUPINE_DEPS: another one).
const cache = { darwin: path.join(os.homedir(), 'Library/Caches'), win32: process.env.LOCALAPPDATA || os.homedir() }[process.platform] || process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
const root = process.env.LUPINE_DEPS ? path.resolve(process.env.LUPINE_DEPS) : __dirname.split(path.sep).includes('node_modules') ? path.join(cache, 'lupine-native') : path.join(__dirname, '..', '.deps');
exports.root = root;

// The app contains the bytecode and an engine for it, so within one build the compiler and the engines have to be of one
// version; what others have doesn't matter. A new environment takes the last one that went through the tests of all platforms,
// whose files are known here (their checksums), and keeps it (hermes.json) until `lupine-native hermes --update`: the
// newest stable one (a tag hermes-v<date and bytecode>.x.y, not a branch) that is there for all platforms.
// A new version here: npx lupine-native hermes --update, all tests, then what .deps/hermes.json says, and
// `shasum -a 256 .deps/hermes-jsi/jsi/*`.
const known = {
  version: '260318099.0.9',
  commit: '68272abc6b3079246c1972be443f595be07dde08',
  compiler: '9ebef498a94d1b077cf217e8a3cb6da3db4623a7aa905c17d89c75e2ae3ecdf58281b117f708c77068752e70ad720f8ac4375cb417e427c6928ee67c322726ba',
  apple: '41d2afb0a90a6c2acdf70951323ff95251bfdbfdee2165b5bd907dad2e9b2219',
  jsi: {
    'jsi.h': 'db2f1ee9291340f3d05b11abdcdc3d12ac84c239e58599d4ef2ac06dbaa14d92',
    'jsi-inl.h': 'a6cbf72ee25991a25cd43049e96fb275c900e24da67d5c2b9581faaca11f06a4',
    'jsi.cpp': 'ece14e1b813760fc1ad4d9fc70bcc8e6281e0d0f32d95a08c5c0d5856cad8761',
    'instrumentation.h': '1395779ad53ec372518b977d077e65a876215bc31a94cf049ed55d0a3d2426f4',
    'hermes-interfaces.h': 'a9be379cc397571d3a985a215aeb58b12b26b90f2bf52716d4d7141e79585020',
  },
};
const tested = known.version;

// Windows: Microsoft has versions of its own, by bytecode. When there is none, Hermes is built from source (hermes.js).
const dlls = {
  99: ['0.0.0-2611.6001-5465d9c7', '114bed1d8042cb9f9b236321077452c48e21e6988c81ee0200f3fa1a63142ebd'],
  100: ['0.0.0-2611.17002-a162404d', 'c5a634b193c5ed14314aeaade43b54b7d3296c9cc2c0e487c84ffc8970b8266c'],
};

const packages = {
  quickjs: {
    url: 'https://github.com/quickjs-ng/quickjs/releases/download/v0.18.0/quickjs-amalgam.zip',
    sha256: '6c05066a6b62b483e2ba0f83d7a16688c6958182b214bfd693529434cef84a9e',
  },
  'webview2-windows': {
    url: 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg',
    sha256: 'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74',
  },
};

// The compiler for Windows apps on a Mac or Linux; LLVM_MINGW or --llvm-mingw: another one
const mingw = {
  darwin: ['macos-universal', '98d340bbb8d46b09ad6886ffba88bd9d5415e131c316de48e6bd7647377446aa'],
  'linux-x64': ['ubuntu-22.04-x86_64', 'e7a15a49a2ea95e9f3d8a9d0cfabe5052a4b10fb4777cc54de5a8c27b64bb701'],
  'linux-arm64': ['ubuntu-22.04-aarch64', '6d9442ead9ace3b3e4c3389bfef69f93f873305e0705e6cc60978ac895320872'],
}[process.platform === 'linux' ? `linux-${process.arch}` : process.platform];
const mingwVersion = '20261117';
const mingwName = mingw && `llvm-mingw-${mingwVersion}-ucrt-${mingw[0]}`;
exports.llvmMingwDir = () => [process.env.LLVM_MINGW, mingw && path.join(root, 'llvm-mingw', mingwName)].find((d) => d && fs.existsSync(path.join(d, 'bin')));
exports.llvmMingw = async () => {
  const there = exports.llvmMingwDir();
  if (there) return there;
  if (!mingw) throw new Error('no llvm-mingw for this computer: --llvm-mingw=<dir>, see https://github.com/mstorsjo/llvm-mingw/releases');
  return path.join(await exports.fetchPackage('llvm-mingw', { url: `https://github.com/mstorsjo/llvm-mingw/releases/download/${mingwVersion}/${mingwName}.tar.xz`, sha256: mingw[1] }), mingwName);
};

/** Returns the folder of the package, downloading it the first time. */
exports.ensure = (name) => exports.fetchPackage(name, packages[name]);

const maven = 'https://repo1.maven.org/maven2/com/facebook/hermes';
const get = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
};
const text = async (url) => (await get(url)).text();

/** Versions that npm (the compiler), Maven (iOS, macOS, Android) and GitHub (the source, for Windows) have; the newest last. */
const findHermes = async () => {
  const number = /\d{9}\.\d+\.\d+/.source;
  const [npm, ios, android] = await Promise.all([get('https://registry.npmjs.org/hermes-compiler').then((r) => r.json()), text(`${maven}/hermes-ios/maven-metadata.xml`), text(`${maven}/hermes-android/maven-metadata.xml`)]);
  const tags = execFileSync('git', ['ls-remote', '--tags', 'https://github.com/facebook/hermes.git'], { encoding: 'utf8', maxBuffer: 1e8 });
  const commits = {};
  for (const [, hash, version] of tags.matchAll(new RegExp(`^(\\w+)\\s+refs/tags/hermes-v(${number})(?:\\^\\{\\})?$`, 'gm'))) commits[version] = hash;
  return Object.keys(npm.versions)
    .filter((v) => commits[v] && [ios, android].every((list) => list.includes(`<version>${v}</version>`)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((version) => ({ version, commit: commits[version], compiler: npm.versions[version].dist }));
};

const chosen = path.join(root, 'hermes.json');
let hermes;
const appleUrl = (version) => `${maven}/hermes-ios/${version}/hermes-ios-${version}-hermes-ios-release.tar.gz`;
/** The version of Hermes here: { version, commit, compiler, apple }. wanted: another one than the tested; again: look for the newest */
exports.hermes = async (wanted = process.env.LUPINE_HERMES, again = false) => {
  if (!hermes && fs.existsSync(chosen)) hermes = JSON.parse(fs.readFileSync(chosen, 'utf8'));
  if (hermes && (!wanted || wanted === hermes.version) && !again) return hermes;
  if (wanted === 'tested' || wanted === tested || (!wanted && !again)) {
    hermes = {
      version: tested,
      commit: known.commit,
      compiler: { url: `https://registry.npmjs.org/hermes-compiler/-/hermes-compiler-${tested}.tgz`, sha512: known.compiler },
      apple: { url: appleUrl(tested), sha256: known.apple },
    };
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(chosen, JSON.stringify(hermes, null, 2));
    console.log(`[lupine-native] Hermes ${tested} (tested); npx lupine-native hermes --update: the newest`);
    return hermes;
  }
  const all = await findHermes();
  const newest = all[all.length - 1];
  const version = wanted || newest.version;
  const found = all.find((h) => h.version === version);
  if (!found) throw new Error(`Hermes ${version} isn't there for all platforms; there are ${all.map((h) => h.version).join(', ')}`);
  const url = appleUrl(version);
  hermes = {
    version,
    commit: found.commit,
    compiler: { url: found.compiler.tarball, sha512: Buffer.from(found.compiler.integrity.replace(/^sha512-/, ''), 'base64').toString('hex') },
    apple: { url, sha256: (await text(`${url}.sha256`)).trim().slice(0, 64) },
  };
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(chosen, JSON.stringify(hermes, null, 2));
  describe(newest.version);
  console.log('[lupine-native]   its files are checked with the checksums of the sites they come from only: test your app with it');
  return hermes;
};

const describe = (newest) => {
  console.log(`[lupine-native] Hermes ${hermes.version}${hermes.version === tested ? ' (tested)' : `, not tested here (${tested} is)`}; the newest is ${newest}`);
  console.log('[lupine-native]   another version: npx lupine-native hermes --update  (the newest),  --update=<version>  or  --update=tested');
};

/** `lupine-native hermes [--update[=version]]` */
exports.showHermes = async (update, wanted) => {
  if (update) return exports.hermes(wanted, true);
  if (!fs.existsSync(chosen)) return exports.hermes();
  await exports.hermes();
  describe((await findHermes()).pop().version);
};

exports.hermesApple = async () => exports.fetchPackage('hermes-apple', (await exports.hermes()).apple);

/** Turns a script into the bytecode of Hermes. */
exports.hermesc = async () => path.join(await exports.fetchPackage('hermes-compiler', (await exports.hermes()).compiler), 'package/hermesc', { darwin: 'osx-bin/hermesc', win32: 'win64-bin/hermesc.exe' }[process.platform] || 'linux64-bin/hermesc');

/** JSI (what Android compiles, and the headers for all) of the same version. */
exports.jsi = async () => {
  const { commit, version } = await exports.hermes();
  const dir = path.join(root, 'hermes-jsi');
  const stamp = path.join(dir, '.commit');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === commit) return dir;
  fs.mkdirSync(path.join(dir, 'jsi'), { recursive: true });
  for (const f of Object.keys(known.jsi)) {
    const code = await text(`https://raw.githubusercontent.com/facebook/hermes/${commit}/API/jsi/jsi/${f}`);
    const actual = crypto.createHash('sha256').update(code).digest('hex');
    if (version === tested && actual !== known.jsi[f]) throw new Error(`${f} of Hermes ${version}: checksum mismatch\n  expected ${known.jsi[f]}\n  actual   ${actual}`);
    fs.writeFileSync(path.join(dir, 'jsi', f), code);
  }
  fs.writeFileSync(stamp, commit);
  return dir;
};

/** hermes.dll for this bytecode; null: there is none. */
exports.hermesDll = async (file) => {
  const bytecode = fs.readFileSync(file).readUInt32LE(8);
  if (!dlls[bytecode]) return null;
  const [version, sha256] = dlls[bytecode];
  const name = 'microsoft.javascript.hermes';
  return exports.fetchPackage('hermes-windows', { url: `https://api.nuget.org/v3-flatcontainer/${name}/${version}/${name}.${version}.nupkg`, sha256 });
};

/** The source of libwebp (what reads WebP on Windows, whose own reader isn't there on all computers). The hash of the commit is that of its content. */
exports.webp = async () => {
  const commit = '4fa21912338357f89e4fd51cf2368325b59e9bd9'; // v1.6.0
  const dir = path.join(root, 'libwebp');
  const stamp = path.join(dir, '.commit');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === commit) return dir;
  console.log('[lupine-native] downloading libwebp');
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  if (!fs.existsSync(path.join(dir, '.git'))) git('init', '-q');
  git('fetch', '-q', '--depth', '1', 'https://github.com/webmproject/libwebp.git', commit);
  git('checkout', '-q', '-f', 'FETCH_HEAD');
  fs.writeFileSync(stamp, commit);
  return dir;
};

// 0.18.0: numbers and objects as keys of a Map or Set nearly all get the same place (fixed after it)
const patchQuickJs = (dir) => {
  const file = path.join(dir, 'quickjs-amalgam.c');
  const code = fs.readFileSync(file, 'utf8');
  const line = 'return h ^ ctx->hash_seed ^ hash32(tag);';
  if (code.includes(line)) fs.writeFileSync(file, code.replace(line, 'h ^= h >> 20 ^ h >> 12; h ^= h >> 7 ^ h >> 4; /* lupine */ return h ^ ctx->hash_seed ^ (hash32)(tag);'));
};

/** The source of QuickJS, and what turns a script into its bytecode on this computer. */
exports.quickjs = async () => {
  const dir = await exports.ensure('quickjs');
  patchQuickJs(dir);
  const build = path.join(dir, 'host');
  const tool = path.join(build, process.platform === 'win32' ? 'Release/qjsbc.exe' : 'qjsbc');
  if (!fs.existsSync(tool)) {
    execFileSync('cmake', ['-S', path.join(__dirname, '..', 'cpp', 'qjsbc'), '-B', build, `-DQUICKJS=${dir}`, '-DCMAKE_BUILD_TYPE=Release'], { stdio: 'ignore' });
    execFileSync('cmake', ['--build', build, '--config', 'Release'], { stdio: 'ignore' });
  }
  return { dir, tool };
};

/** only: what to unpack; inner: an archive in it, which is unpacked, too */
exports.fetchPackage = async (name, { url, sha256, sha512, type, only = [], inner }) => {
  const wanted = sha256 || sha512;
  const dir = path.join(root, name);
  const stamp = path.join(dir, '.sha256');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === wanted) return dir;

  console.log(`[lupine-native] downloading ${name}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  const actual = crypto.createHash(sha256 ? 'sha256' : 'sha512').update(data).digest('hex');
  if (actual !== wanted) throw new Error(`${name}: checksum mismatch\n  expected ${wanted}\n  actual   ${actual}`);

  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(root, `${name}${type || path.extname(url)}`);
  fs.writeFileSync(file, data);
  // bsdtar (macOS, Windows 10+) reads both; elsewhere a .nupkg needs unzip
  if (/\.(nupkg|zip|appx)$/.test(file) && process.platform === 'linux') execFileSync('unzip', ['-qo', file, ...only.map((o) => `${o}*`), '-d', dir]);
  else execFileSync('tar', ['-xf', file, '-C', dir, ...only]);
  fs.rmSync(file);
  if (inner) execFileSync('tar', ['-xf', path.join(dir, inner), '-C', dir]);
  fs.writeFileSync(stamp, wanted);
  return dir;
};
