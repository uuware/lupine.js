// app source -> one app.js (or app.hbc) per platform
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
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
 * @param {{ entry: string, out: string, platform: string, release?: boolean, minify?: boolean, compiler?: string, bytecode?: boolean, engine?: string, watch?: boolean, define: Record<string, string>, format?: string }} options
 * compiler: hermesc or qjsbc; bytecode: use it. minify: default release. watch: web only.
 * define: defines() of web-build.js and more; format: iife, or cjs (a subpackage of a mini program: module.exports)
 * @returns {Promise<string>} the file to ship
 */
exports.bundle = async ({ entry, out, platform, release, minify = release, compiler, bytecode, engine = 'hermes', watch, define, format = 'iife' }) => {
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
    plugins: native ? [nativeGuard] : [],
    logLevel: watch ? 'info' : 'warning',
  };
  if (watch && !native) {
    const context = await esbuild.context(options);
    await context.watch();
    return new Promise(() => {}); // until it is stopped
  }
  await esbuild.build(options);

  if (native && engine === 'quickjs') {
    if (!(release || bytecode) || !compiler) return out;
    const qbc = out.replace(/\.js$/, '.qbc');
    execFileSync(compiler, [out, qbc]);
    return qbc;
  }
  if (native && compiler && bytecode) {
    const hbc = out.replace(/\.js$/, '.hbc');
    execFileSync(compiler, ['-emit-binary', ...(release ? ['-O'] : ['-Og', '-g']), '-Xes6-block-scoping', '-w', '-out', hbc, out]);
    return hbc;
  }
  return out;
};
