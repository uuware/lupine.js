// app source -> one app.js (or app.hbc) per platform
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { fasterThree } = require('./three');
const { loaders, natives, resolveExtensions } = require('./web-build');

// Code that touches the DOM can't get into a native bundle.
const nativeGuard = {
  name: 'lupine-native-guard',
  setup(build) {
    build.onResolve({ filter: /^(lupine\.(web|web\.components|press|api|native\.core\/web)(\/|$)|lupine\.core\/dom|node:)/ }, (args) => {
      // the markdown sites of lupine.press as apps
      if (args.path === 'lupine.press/native') return undefined;
      return {
        errors: [{ text: `"${args.path}" uses the DOM or Node.js and is not available in native apps (only lupine.native.core/web may)` }],
      };
    });
  },
};

/**
 * @param {{ entry: string, out: string, platform: string, release?: boolean, minify?: boolean, compiler?: string, bytecode?: boolean, engine?: string, watch?: boolean, define: Record<string, string>, format?: string, prepare?: (js: string) => void, onRebuild?: (file: string | null, errors: string, times?: { bundle: number, compile: number }) => void }} options
 * compiler: hermesc or qjsbc; bytecode: use it. minify: default release. watch: the web; native with onRebuild (lupine-native dev).
 * define: defines() of web-build.js and more; format: iife, or cjs (a subpackage of a mini program: module.exports)
 * prepare: changes the JS that esbuild made, before it is compiled
 * @returns {Promise<string>} the file to ship
 */
exports.bundle = async ({ entry, out, platform, release, minify = release, compiler, bytecode, engine = 'hermes', watch, define, format = 'iife', prepare, onRebuild }) => {
  const native = natives.includes(platform);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.rmSync(path.join(path.dirname(out), 'assets'), { recursive: true, force: true });
  const options = {
    entryPoints: { [path.basename(out, '.js')]: entry },
    outdir: path.dirname(out),
    // files that the app imports: asset:/name on native, next to the page on the web
    loader: loaders,
    assetNames: 'assets/[name]-[hash]',
    publicPath: native ? 'asset:/' : '',
    bundle: true,
    format,
    platform: native ? 'neutral' : 'browser',
    mainFields: ['module', 'main'],
    // a mini program: the DevTools pack it for phones with a parser that has no ?. and ??
    target: platform === 'weapp' || platform === 'douyin' || platform === 'minigame' ? 'es2019' : 'es2020',
    jsx: 'automatic',
    jsxImportSource: 'lupine.native.core',
    minify: !!minify,
    sourcemap: !release && !native ? 'inline' : false,
    resolveExtensions: resolveExtensions(platform),
    define,
    // browsers compile JavaScript, the engines of apps and mini programs often don't
    plugins: native ? [nativeGuard, fasterThree] : platform === 'web' ? [] : [fasterThree],
    logLevel: watch ? 'info' : 'warning',
  };
  if (watch && !native) {
    const context = await esbuild.context(options);
    await context.watch();
    return new Promise(() => {}); // until it is stopped
  }

  const compile = () => {
    if (prepare) prepare(out);
    if (native && engine === 'quickjs') {
      if (!(release || bytecode) || !compiler) return out;
      const qbc = out.replace(/\.js$/, '.qbc');
      execFileSync(compiler, [out, qbc], { stdio: ['ignore', 'pipe', 'pipe'] });
      return qbc;
    }
    if (native && compiler && bytecode) {
      const hbc = out.replace(/\.js$/, '.hbc');
      // run in the folder of the bundle with its name only: hermesc keeps the file name it is given in the bytecode,
      // and it shows in every stack trace (an absolute path would show the folders, and the user name, of this computer)
      execFileSync(compiler, ['-emit-binary', ...(release ? ['-O'] : ['-Og', '-g']), '-Xes6-block-scoping', '-w', '-out', path.basename(hbc), path.basename(out)], {
        cwd: path.dirname(out),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return hbc;
    }
    return out;
  };

  // lupine-native dev: built again when a source changes; onRebuild gets the file, or the errors
  if (watch && onRebuild) {
    const text = (messages) => esbuild.formatMessagesSync(messages, { kind: 'error', color: false }).join('\n');
    let lastText = '';
    let lastFile = '';
    options.plugins = [
      ...options.plugins,
      {
        name: 'lupine-native-dev',
        setup(build) {
          let started = 0;
          build.onStart(() => void (started = Date.now()));
          build.onEnd((result) => {
            if (result.errors.length) return onRebuild(null, text(result.errors));
            try {
              const built = Date.now();
              // the same code (a file that the app doesn't use changed): the compiler isn't needed
              const code = fs.readFileSync(out, 'utf8');
              if (code === lastText && lastFile) return onRebuild(lastFile, '', { bundle: built - started, compile: 0 });
              lastText = code;
              lastFile = compile();
              onRebuild(lastFile, '', { bundle: built - started, compile: Date.now() - built });
            } catch (e) {
              lastText = '';
              onRebuild(null, `${path.basename(compiler || 'compiler')}: ${String(e.stderr || e.stdout || e.message).trim()}`);
            }
          });
        },
      },
    ];
    options.logLevel = 'silent';
    options.metafile = true;
    const context = await esbuild.context(options);
    // the folders of the sources, watched by the system (esbuild's own watch looks at the files from time to time: up to
    // a second later); not node_modules, not the folder of the build
    const outDir = path.resolve(path.dirname(out));
    const inputs = new Set();
    const watched = new Map();
    let timer = null;
    let running = false;
    let again = false;
    const changed = (dir) => (kind, name) => {
      // a source, or a new file that may be one (not what editors keep aside)
      if (name && !inputs.has(path.join(dir, String(name))) && !(kind === 'rename' && /\.(m?[jt]sx?|json|css|svg|png|jpe?g|webp|mp3|wav|ttf|otf)$/i.test(String(name)))) return;
      clearTimeout(timer);
      timer = setTimeout(rebuild, 30);
    };
    const rebuild = async () => {
      if (running) return void (again = true);
      running = true;
      try {
        const result = await context.rebuild();
        for (const input of Object.keys(result.metafile?.inputs || {})) {
          const file = path.resolve(input);
          const dir = path.dirname(file);
          inputs.add(file);
          if (watched.has(dir) || dir === outDir || dir.startsWith(outDir + path.sep) || dir.split(path.sep).includes('node_modules') || !fs.existsSync(dir)) continue;
          try {
            watched.set(dir, fs.watch(dir, changed(dir)));
          } catch {
            watched.set(dir, null); // too many for the system: esbuild's watch sees them
          }
        }
      } catch {} // the errors went to onRebuild
      running = false;
      if (again) {
        again = false;
        rebuild();
      }
    };
    await rebuild();
    if (!watched.size || [...watched.values()].includes(null)) await context.watch();
    return context;
  }
  await esbuild.build(options);
  return compile();
};
