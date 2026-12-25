// Hermes from source, as static libraries: it becomes part of the program, which runs bytecode only (no compiler for scripts, so
// no `eval`, and no Intl). It is built once for each target, about 10 minutes; --hermes=prebuilt takes the packages of Meta and
// Microsoft instead.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const deps = require('./deps');
const doctor = require('./doctor');

const { root } = deps;
const unicode = path.join(__dirname, '..', 'cpp', 'hermes');

/** Waits until no other process has it (or that has ended without giving it back). */
const lock = (exports.lock = async (file) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let told = false; ; ) {
    try {
      fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
      return () => fs.rmSync(file, { force: true });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    const owner = Number(fs.existsSync(file) && fs.readFileSync(file, 'utf8'));
    let lives = true;
    try {
      if (owner) process.kill(owner, 0);
    } catch (e) {
      lives = e.code === 'EPERM';
    }
    if (!lives) fs.rmSync(file, { force: true });
    else {
      if (!told) console.log('[lupine-native] waiting for another build of the same');
      told = true;
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
});

// -O3: scripts are 10 % faster than with -Os (JSON, objects and garbage 15 %) for 0.3 MB (measured on an Android phone)
const TYPE = 'Release';

/**
 * @param {{ platform: 'windows' | 'macos' | 'ios' | 'android', arch: string, simulator?: boolean, mingw?: string, toolchain?: string, sdk?: string }} target
 * @returns {Promise<string>} a folder with include and lib
 */
exports.build = async (target) => {
  const { result, done } = await place(target);
  if (done) return result;
  // one at a time: they share the source
  const free = await lock(path.join(root, 'hermes-source.lock'));
  try {
    return await build(target);
  } finally {
    free();
  }
};

/** The source of Hermes (checked out once, shared by all builds) and a function that runs a step with its output in <name>.log. */
const prepare = (name, { commit, version }) => {
  const work = path.join(root, 'hermes-source');
  const source = path.join(work, 'src');
  fs.mkdirSync(source, { recursive: true });
  const log = path.join(work, `${name}.log`);
  fs.rmSync(log, { force: true });
  const run = (cmd, args, cwd = work) => {
    const out = fs.openSync(log, 'a');
    try {
      execFileSync(cmd, args, { cwd, stdio: ['ignore', out, out] });
    } catch (e) {
      const tail = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').slice(-15).join('\n') : '';
      throw new Error(`${tail}\n\n[lupine-native] building Hermes ${version} failed: ${log}\n  a version that is known to work: npx lupine-native hermes --update=tested\n  without building it:             --hermes=prebuilt`);
    } finally {
      fs.closeSync(out);
    }
  };
  // the hash of the commit is that of its content
  if (!fs.existsSync(path.join(source, '.git'))) run('git', ['init', '-q'], source);
  let now = '';
  try {
    now = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: source, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {}
  if (now !== commit) {
    run('git', ['fetch', '-q', '--depth', '1', 'https://github.com/facebook/hermes.git', commit], source);
    run('git', ['checkout', '-q', '-f', 'FETCH_HEAD'], source);
  }
  // its functions for languages are empty without ICU or Java: ours ask the system
  fs.copyFileSync(path.join(unicode, 'PlatformUnicodeLite.cpp'), path.join(source, 'lib/Platform/Unicode/PlatformUnicodeLite.cpp'));
  fs.copyFileSync(path.join(unicode, 'unicode.h'), path.join(source, 'lib/Platform/Unicode/lupine_unicode.h'));
  // it needs Python for one small script only, which node can be, too
  const lists = path.join(source, 'CMakeLists.txt');
  fs.writeFileSync(lists, fs.readFileSync(lists, 'utf8').replace(/find_package\(Python COMPONENTS Interpreter\)\s+if ?\(NOT Python_Interpreter_FOUND\)[\s\S]*?endif\(\)/, `set(Python_EXECUTABLE "${process.execPath.replace(/\\/g, '/')}")`));
  fs.writeFileSync(path.join(source, 'lib/InternalJavaScript/xxd.py'), "console.log([...require('fs').readFileSync(process.argv[2])].map((b, i) => `0x${b.toString(16)}${i % 12 === 11 ? ',\\n' : ', '}`).join(''));\n");
  return { work, source, log, run };
};

/** Where the result for a target is, and whether all of it is there. */
const place = async ({ platform, arch, simulator, mingw, aot }) => {
  const { commit } = await deps.hermes();
  const name = ['hermes', platform, simulator && 'simulator', platform === 'windows' && !mingw && 'msvc', arch].filter(Boolean).join('-');
  // what is ours in it counts, too
  const wanted = [commit, TYPE, ...fs.readdirSync(unicode).filter((f) => /^\w+\.(cpp|h)$/.test(f)).sort().map((f) => fs.readFileSync(path.join(unicode, f), 'utf8'))].join('\n');
  // projects with other versions may share the folder
  const result = path.join(root, `${name}-${crypto.createHash('sha256').update(wanted).digest('hex').slice(0, 8)}`);
  const stamp = path.join(result, '.commit');
  const built = fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === wanted;
  // --aot: also the headers that the C of shermes needs (made for builds of before by configuring only)
  return { name, wanted, result, stamp, built, done: built && (!aot || fs.existsSync(path.join(result, 'aot'))) };
};

const build = async (target) => {
  const { platform, arch, simulator, mingw, toolchain, sdk } = target;
  // that of Android has Ninja with it: Windows has no make
  const android = platform === 'android' && doctor.androidTools(sdk);
  const cmake = android ? android.cmake : 'cmake';
  const { commit, version } = await deps.hermes();
  const hermesc = await deps.hermesc();
  // again: another build may have made it while this one waited
  const { name, wanted, result, stamp, built, done } = await place(target);
  if (done) return result;

  const { work, source, log, run } = prepare(name, { commit, version });
  const configureOnly = built;
  console.log(configureOnly ? `[lupine-native] Hermes ${version} for ${name.slice(7)}: what --aot needs` : `[lupine-native] building Hermes ${version} for ${name.slice(7)}, once, about 10 minutes (${path.relative(process.cwd(), log)})`);
  // the compiler for the scripts that are part of Hermes
  const host = path.join(work, 'host.cmake');
  fs.writeFileSync(host, ['hermesc', 'shermes'].map((t) => `add_executable(imported-${t} IMPORTED)\nset_target_properties(imported-${t} PROPERTIES IMPORTED_LOCATION "${hermesc.replace(/\\/g, '/')}")\n`).join(''));

  // on Android it attaches its thread of finalizers to Java; ours don't call Java
  fs.mkdirSync(path.join(work, 'stubs/fbjni'), { recursive: true });
  fs.writeFileSync(path.join(work, 'stubs/fbjni/fbjni.h'), '#pragma once\nnamespace facebook::jni {\nstruct ThreadScope {\n  ThreadScope() {}\n};\n} // namespace facebook::jni\n');

  fs.mkdirSync(path.join(work, 'stubs/mingw'), { recursive: true });
  fs.writeFileSync(path.join(work, 'stubs/mingw/Windows.h'), '#include_next <windows.h>\n');

  const apple = platform === 'macos' || platform === 'ios';
  const options = {
    CMAKE_BUILD_TYPE: TYPE,
    CMAKE_POSITION_INDEPENDENT_CODE: 'ON',
    HERMES_ENABLE_TEST_SUITE: 'OFF',
    HERMES_ENABLE_TOOLS: 'OFF',
    HERMES_ENABLE_DEBUGGER: 'OFF',
    HERMES_BUILD_LEAN_LIBHERMES: 'ON',
    HERMES_UNICODE_LITE: apple ? 'OFF' : 'ON',
    IMPORT_HOST_COMPILERS: host,
    ...(platform === 'windows' && { HERMES_STATIC_LINK: 'ON' }),
    ...(mingw && {
      CMAKE_TOOLCHAIN_FILE: toolchain,
      LLVM_MINGW: mingw,
      // Hermes takes Visual Studio for granted
      // ("-I" of the stubs: "Windows.h", which llvm-mingw has in small letters, as Linux sees it)
      CMAKE_CXX_FLAGS: `-include exception -include type_traits -include cstdint -D_WINDOWS -DWIN32 -D_USE_MATH_DEFINES -DNOMINMAX "-I${source}/external/llvh/lib/Support" "-I${path.join(work, 'stubs/mingw')}"`,
      CMAKE_C_FLAGS: '-D_WINDOWS -DWIN32 -D_USE_MATH_DEFINES',
    }),
    ...(apple && { CMAKE_OSX_ARCHITECTURES: arch, CMAKE_OSX_DEPLOYMENT_TARGET: platform === 'ios' ? '15.1' : '11.0' }),
    ...(platform === 'ios' && { CMAKE_SYSTEM_NAME: 'iOS', CMAKE_OSX_SYSROOT: simulator ? 'iphonesimulator' : 'iphoneos' }),
    ...(platform === 'android' && { CMAKE_TOOLCHAIN_FILE: path.join(sdk, 'ndk', doctor.ndkVersion, 'build/cmake/android.toolchain.cmake').replace(/\\/g, '/'), ANDROID_ABI: arch, ANDROID_PLATFORM: 'android-24', ANDROID_STL: 'c++_shared', CMAKE_CXX_FLAGS: `-U_WINDOWS "-I${path.join(work, 'stubs').replace(/\\/g, '/')}"`, CMAKE_C_FLAGS: '-U_WINDOWS' }), // (on Windows Hermes takes that for the target)
  };
  const build = path.join(work, name);
  fs.rmSync(build, { recursive: true, force: true });
  run(cmake, ['-S', source, '-B', build, ...(android ? ['-G', 'Ninja', `-DCMAKE_MAKE_PROGRAM=${android.ninja.replace(/\\/g, '/')}`] : []), ...(platform === 'windows' && !mingw ? ['-A', arch === 'arm64' ? 'ARM64' : 'x64'] : []), ...Object.entries(options).map(([k, v]) => `-D${k}=${v}`)]);
  if (configureOnly) {
    aotHeaders(source, build, result);
    fs.rmSync(build, { recursive: true, force: true });
    return result;
  }
  run(cmake, ['--build', build, '--config', TYPE, '--target', 'hermesvmlean_a', '--parallel', String(Math.max(2, Math.floor(os.cpus().length / 2)))]);

  fs.rmSync(result, { recursive: true, force: true });
  fs.mkdirSync(path.join(result, 'lib'), { recursive: true });
  fs.cpSync(path.join(source, 'API/hermes'), path.join(result, 'include/hermes'), { recursive: true });
  fs.cpSync(path.join(source, 'API/jsi/jsi'), path.join(result, 'include/jsi'), { recursive: true });
  fs.cpSync(path.join(source, 'public'), path.join(result, 'include'), { recursive: true });
  fs.copyFileSync(path.join(source, 'LICENSE'), path.join(result, 'LICENSE'));
  for (const f of fs.readdirSync(build, { recursive: true })) {
    if (/(^|[\\/])(lib)?(hermesvmlean_a|jsi|boost_context)\.(a|lib)$/.test(f)) fs.copyFileSync(path.join(build, f), path.join(result, 'lib', path.basename(f)));
  }
  if (mingw) {
    // llvh leaves these two to the platform, and has none for MinGW
    const file = path.join(work, 'atomic.cpp');
    fs.writeFileSync(
      file,
      `#include <atomic>
namespace llvh::sys {
void MemoryFence() { std::atomic_thread_fence(std::memory_order_seq_cst); }
unsigned CompareAndSwap(volatile unsigned* p, unsigned value, unsigned old) { return __sync_val_compare_and_swap(p, old, value); }
}
`
    );
    run(path.join(mingw, 'bin/x86_64-w64-mingw32-clang++'), ['-O2', '-c', file, '-o', path.join(result, 'lib/atomic.obj')]);
  }
  aotHeaders(source, build, result);
  fs.rmSync(build, { recursive: true, force: true });
  fs.writeFileSync(stamp, wanted);
  return result;
};

/** --aot: the headers of the VM for the C that shermes makes, with the configuration of this build (compressed pointers on phones) */
const aotHeaders = (source, build, result) => {
  fs.rmSync(path.join(result, 'aot'), { recursive: true, force: true });
  fs.cpSync(path.join(source, 'include'), path.join(result, 'aot/include'), { recursive: true });
  fs.copyFileSync(path.join(build, 'lib/config/libhermesvm-config.h'), path.join(result, 'aot/include/libhermesvm-config.h'));
};

/** --aot: shermes for this computer (Static Hermes: JS -> C), from the same source as the VM; built once, a few minutes */
exports.shermes = async () => {
  const free = await lock(path.join(root, 'hermes-source.lock'));
  try {
    const { commit, version } = await deps.hermes();
    const result = path.join(root, `shermes-${commit.slice(0, 8)}`);
    const tool = path.join(result, process.platform === 'win32' ? 'shermes.exe' : 'shermes');
    if (fs.existsSync(tool)) return tool;
    const { work, source, log, run } = prepare('shermes', { commit, version });
    console.log(`[lupine-native] building shermes (Hermes ${version}), once, a few minutes (${path.relative(process.cwd(), log)})`);
    const build = path.join(work, 'host-shermes');
    run('cmake', ['-S', source, '-B', build, '-DCMAKE_BUILD_TYPE=Release', '-DHERMES_ENABLE_TEST_SUITE=OFF', '-DHERMES_ENABLE_DEBUGGER=OFF']);
    run('cmake', ['--build', build, '--config', 'Release', '--target', 'shermes', '--parallel', String(Math.max(2, Math.floor(os.cpus().length / 2)))]);
    const built = fs.readdirSync(build, { recursive: true }).map((f) => path.join(build, f)).find((f) => /[\\/]bin[\\/](Release[\\/])?shermes(\.exe)?$/.test(f));
    fs.mkdirSync(result, { recursive: true });
    fs.copyFileSync(built, tool);
    fs.chmodSync(tool, 0o755);
    return tool;
  } finally {
    free();
  }
};
