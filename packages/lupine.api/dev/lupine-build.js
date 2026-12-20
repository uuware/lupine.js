// esbuild command tools

const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs/promises');
const net = require('net');
const {
  runCmd,
  copyFolder,
  sendRequest,
  loadEnv,
  readJson,
  pathExists,
  cpIndexHtml,
  pluginIfelse,
  markdownProcessOnEnd,
  obfuscatePlugin,
  sha256,
} = require('./index.js');
const { stopCmd, waitCmdExit, isCmdAlive, isStopping } = require('./run-cmd.js');
const cp = require('child_process');

const isPortInUse = async (port) => {
  if (!port) return false;
  return new Promise((resolve) => {
    const client = new net.Socket();
    client.setTimeout(300);
    client.once('connect', () => {
      client.destroy();
      resolve(true);
    });
    client.once('timeout', () => {
      client.destroy();
      resolve(false);
    });
    client.once('error', () => {
      client.destroy();
      resolve(false);
    });
    client.connect(Number(port), '127.0.0.1');
  });
};

const waitPortClosed = async (httpPort, maxWaitMs = 3000) => {
  if (!httpPort) return true;
  const startTime = Date.now();
  while (Date.now() - startTime < maxWaitMs) {
    const inUse = await isPortInUse(httpPort);
    if (!inUse) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

// who listens on the ports (macOS / Linux), each program once, for the message when it is not this project's server.
// A server that has lost its terminal (the editor crashed) may not end with kill: then kill -9.
const portHolders = (ports) => {
  if (process.platform === 'win32') return ports.map((port) => `  (find it: netstat -ano | findstr :${port})`).join('\n');
  try {
    const out = cp.execFileSync('lsof', ['-nP', ...ports.map((port) => `-iTCP:${port}`), '-sTCP:LISTEN'], { encoding: 'utf8', timeout: 3000 });
    const pids = [...new Set(out.split('\n').slice(1).map((l) => l.trim().split(/\s+/)[1]).filter(Boolean))];
    const lines = pids.map((pid) => {
      let command = '';
      try {
        command = cp.execFileSync('ps', ['-o', 'command=', '-p', pid], { encoding: 'utf8', timeout: 3000 }).trim();
      } catch {}
      return `  pid ${pid}: ${command}`;
    });
    if (lines.length > 0) return `${lines.join('\n')}\n  (stop it: kill ${pids.join(' ')}; if it is still there after a few seconds: kill -9 ${pids.join(' ')})`;
  } catch {}
  return ports.map((port) => `  (find it: lsof -nP -iTCP:${port} -sTCP:LISTEN)`).join('\n');
};

const waitServerReady = async (httpPort, maxWaitMs = 15000) => {
  if (!httpPort) return true;
  const startTime = Date.now();
  while (Date.now() - startTime < maxWaitMs) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1000);
      const res = await fetch(`http://127.0.0.1:${httpPort}/`, { signal: controller.signal });
      clearTimeout(timer);
      if (res) return true;
    } catch (err) {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};

class BuildCoordinator {
  constructor() {
    this.activeBuilds = new Set();
    this.serverChanged = false;
    this.clientChanged = false;
    this.settleTimer = null;
    this.isServerRestarting = false;
    this.isDev = false;
    this.npmCmd = '';
    this.httpPort = '';
    this.httpsPort = '';
    this.isInitialized = false;
    // the running "npm run <cmd>" of runCmd: the dev server this tool started
    this.serverCmd = null;
  }

  init({ isDev, npmCmd, httpPort, httpsPort }) {
    this.isDev = isDev;
    this.npmCmd = npmCmd;
    this.httpPort = httpPort;
    this.httpsPort = httpsPort || '';
  }

  setInitialized(val) {
    this.isInitialized = val;
    if (this.isInitialized && this.activeBuilds.size === 0 && (this.serverChanged || this.clientChanged)) {
      this.scheduleSettle();
    }
  }

  onBuildStart(buildId, type) {
    if (!this.isDev) return;

    this.activeBuilds.add(buildId);

    if (this.isInitialized) {
      if (type === 'server') {
        this.serverChanged = true;
      } else {
        this.clientChanged = true;
      }

      if (this.settleTimer) {
        clearTimeout(this.settleTimer);
        this.settleTimer = null;
      }
    }
  }

  onBuildEnd(buildId, type) {
    if (!this.isDev) return;

    this.activeBuilds.delete(buildId);

    if (!this.isInitialized) return;

    if (this.activeBuilds.size > 0) {
      return;
    }

    this.scheduleSettle();
  }

  scheduleSettle() {
    if (this.settleTimer) {
      clearTimeout(this.settleTimer);
    }
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.onAllBuildsSettled();
    }, 400);
  }

  async waitPortClosed(httpPort, maxWaitMs = 3000) {
    return waitPortClosed(httpPort, maxWaitMs);
  }

  async waitServerReady(httpPort, maxWaitMs = 15000) {
    return waitServerReady(httpPort, maxWaitMs);
  }

  async onAllBuildsSettled() {
    if (!this.isDev) return;
    if (this.activeBuilds.size > 0) return;
    if (this.isServerRestarting) return;

    const needRestart = this.serverChanged;
    const needRefresh = this.clientChanged || needRestart;

    if (!needRestart && !needRefresh) return;

    this.serverChanged = false;
    this.clientChanged = false;

    if (needRestart) {
      this.isServerRestarting = true;
      try {
        await this.restartServer();
      } catch (err) {
        console.error('[dev-server] Failed to restart server:', err);
      } finally {
        this.isServerRestarting = false;
        if (this.activeBuilds.size === 0 && (this.serverChanged || this.clientChanged)) {
          this.scheduleSettle();
        }
      }
    }

    // Check if new build started while server was restarting
    if (this.activeBuilds.size > 0 || this.serverChanged) {
      console.log('[dev-build] New build detected during restart, postponing refresh...');
      return;
    }

    // Wait until server is ready to accept requests
    const isReady = await this.waitServerReady(this.httpPort, 15000);
    if (!isReady) {
      console.error(`[dev-server] Server on port ${this.httpPort} failed to respond, skip refresh.`);
      return;
    }

    // Check again if a new build started while waiting for server ready
    if (this.activeBuilds.size > 0 || this.serverChanged) {
      console.log('[dev-build] New build detected while waiting for server ready, postponing refresh...');
      return;
    }

    if (needRefresh) {
      await this.refreshServer();
    }
  }

  // the dev server's /debug/shutdown (with the dev token): it saves its data and exits; another program ignores it
  async requestShutdown() {
    const rawToken = process.env['DEV_TOKEN'] || '';
    if (!rawToken) {
      console.warn('[dev-server] DEV_TOKEN is not set; skipping /debug/shutdown request.');
      return;
    }
    const url = `http://127.0.0.1:${this.httpPort}/debug/shutdown`;
    console.log('[dev-server] Shutting down old server: ', url);
    await sendRequest(url, this.isDev ? 2 : 0, {
      method: 'POST',
      headers: { 'x-dev-token': sha256(rawToken) },
    });
  }

  // the ports of the server that are taken
  async busyPorts() {
    const ports = [this.httpPort, this.httpsPort].filter((p) => p && p !== '0');
    const busy = [];
    for (const port of ports) {
      if (await isPortInUse(port)) busy.push(port);
    }
    return busy;
  }

  reportBusyPorts(busy) {
    console.error(
      `\n[dev-server] Port ${busy.join(', ')} is used by another program (another project's dev server?),` +
        ` so this server can't start:\n${portHolders(busy)}\n`
    );
  }

  startServer() {
    const child = runCmd(this.npmCmd);
    this.serverCmd = child;
    child.once('exit', (code, signal) => {
      if (this.serverCmd === child && !this.isServerRestarting && !isStopping()) {
        console.error(`[dev-server] The server has ended (code ${code}, signal ${signal}); a change of server code starts it again.`);
      }
    });
  }

  async restartServer() {
    if (!this.httpPort) return;
    await this.requestShutdown();
    const old = this.serverCmd;
    if (old && isCmdAlive(old)) {
      // all of its processes end (npm, the loader, the server); one that hangs is stopped
      if (!(await waitCmdExit(old, 8000))) await stopCmd(old, 4000);
    } else {
      await this.waitPortClosed(this.httpPort, 3000);
    }
    this.serverCmd = null;

    // a second server would only get EADDRINUSE: the port's program is shown instead
    const busy = await this.busyPorts();
    if (busy.length > 0) {
      this.reportBusyPorts(busy);
      return;
    }
    console.log('[dev-server] Starting server: ', this.npmCmd);
    if (this.isDev && this.npmCmd) {
      this.startServer();
    }
  }

  async refreshServer() {
    if (!this.httpPort) return;
    const rawToken = process.env['DEV_TOKEN'] || '';
    if (!rawToken) {
      console.warn('[dev-server] DEV_TOKEN is not set; skipping /debug/refresh request.');
      return;
    }
    const token = sha256(rawToken);
    const url = `http://127.0.0.1:${this.httpPort}/debug/refresh`;
    console.log('[dev-server] Refresh Server: ', url);
    await sendRequest(url, this.isDev ? 2 : 0, {
      method: 'POST',
      headers: { 'x-dev-token': token },
    });
  }

  // watch() starts the first builds and returns before they end: the server starts on what they write, not on the
  // files of the last run (an app would answer with its old API). Done when no build has run for 300 ms.
  async waitFirstBuilds(maxWaitMs = 300000) {
    const end = Date.now() + maxWaitMs;
    for (let quiet = 0; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
      quiet = this.activeBuilds.size === 0 ? quiet + 1 : 0;
      if (quiet >= 3) return true;
    }
    return false;
  }

  async startInitialServer() {
    if (!this.isDev || !this.npmCmd) return;
    if (!(await this.waitFirstBuilds())) console.warn('[dev-server] The first builds take long: starting the server anyway.');
    let busy = await this.busyPorts();
    if (busy.length > 0 && busy.includes(this.httpPort)) {
      // a server of this project that was left running (from before this fix) stops on the dev token
      console.warn(`[dev-server] Port ${this.httpPort} is in use, asking the server there to stop (an old dev server?)...`);
      await this.requestShutdown();
      await this.waitPortClosed(this.httpPort, 6000);
      busy = await this.busyPorts();
    }
    if (busy.length > 0) {
      this.reportBusyPorts(busy);
      process.exit(1);
    }
    console.log('[dev-server] Initial build complete. Starting server: ', this.npmCmd);
    this.startServer();
    const isReady = await this.waitServerReady(this.httpPort, 20000);
    if (isReady) {
      console.log(`[dev-server] Server on port ${this.httpPort} is ready.`);
    } else {
      console.error(`[dev-server] Server on port ${this.httpPort} did not become ready within timeout.`);
    }
  }
}

const coordinator = new BuildCoordinator();

const triggerHandle = {
  restart: null,
  refresh: null,
};

// restart server for server code changes
const triggerReStartServer = async (isDev, npmCmd, httpPort) => {
  coordinator.serverChanged = true;
  coordinator.scheduleSettle();
};

// refresh server for client code changes
const triggerRefreshServer = async (isDev, httpPort) => {
  coordinator.clientChanged = true;
  coordinator.scheduleSettle();
};

// watch server code changes
const watchServerPlugin = (isDev, npmCmd, httpPort, buildId = 'server') => {
  return {
    name: 'watchServerPlugin',
    setup(build) {
      build.onStart(() => {
        coordinator.onBuildStart(buildId, 'server');
      });
      build.onEnd(async (res) => {
        // console.log(`Build meta data: `, res);
        console.log(`[dev-server] Build finished: ${buildId}`);
        coordinator.onBuildEnd(buildId, 'server');
      });
    },
  };
};

// watch server code changes
const watchServerLoader = async (isDev, npmCmd, httpPort, serverRootPath) => {
  const cmd = isDev ? esbuild.context : esbuild.build;
  const ctx = await cmd({
    entryPoints: ['apps/server/src/server-loader.ts'],
    // outdir: path.join(serverRootPath, 'server'),
    outfile: path.join(serverRootPath, 'server', 'server-loader.js'),
    platform: 'node',
    sourcemap: isDev ? 'inline' : false, // inline
    format: 'cjs',
    bundle: true,
    treeShaking: true,
    metafile: true,
    minify: !isDev,
    plugins: [watchServerPlugin(isDev, npmCmd, httpPort, 'server-loader')],
  });

  isDev && (await ctx.watch());
  isDev && console.log('[dev-server] Watching...');
};

// watch server code changes
const watchServer = async (isDev, npmCmd, httpPort, serverRootPath, extraExternals = []) => {
  const cmd = isDev ? esbuild.context : esbuild.build;
  const ctx = await cmd({
    entryPoints: ['apps/server/src/index.ts'],
    outdir: path.join(serverRootPath, 'server'),
    platform: 'node',
    sourcemap: isDev ? 'inline' : false, // inline
    format: 'cjs',
    bundle: true,
    treeShaking: true,
    metafile: true,
    external: [
      'better-sqlite3',
      'mysql2',
      'mysql2/promise',
      'mssql',
      'oracledb',
      'pg',
      'nodemailer',
      'pdfkit',
      'sharp',
      ...extraExternals,
    ],
    loader: { '.svg': 'text', '.glsl': 'text', '.png': 'file', '.gif': 'file', '.html': 'text' },
    minify: !isDev,
    plugins: [watchServerPlugin(isDev, npmCmd, httpPort, 'server')],
  });

  isDev && (await ctx.watch());
  isDev && console.log('[dev-server] Watching...');
};

// copy files to output directory
const copyCache = new Map();
const writeBuildTimeFiles = async (saved) => {
  if (!saved.webVersionFile) return;
  const versionStr = new Date().toISOString();
  const buildTimeContent = `export const version = "${versionStr}";\n`;
  const sourceBuildTimePath = path.join(saved.appDir, saved.webVersionFile);
  await fs.writeFile(sourceBuildTimePath, buildTimeContent, 'utf8');
};

const clientProcessOnEnd = async (saved) => {
  saved.indexHtml &&
    cpIndexHtml(
      saved.indexHtml,
      path.join(saved.outdir, 'index.html'),
      saved.appName,
      saved.isDev,
      saved.isMobile,
      saved.defaultThemeName,
      saved.outdirData,
      saved.outdirSub
    );

  const assets = saved['copyFiles'];
  if (assets) {
    for (const oneDir of assets) {
      if (!(await pathExists(oneDir.from))) {
        console.warn(`[dev-client:${saved.appName}] copyFiles: ${oneDir.from} is not there`);
        continue;
      }
      await copyFolder(copyCache, oneDir.from, oneDir.to, saved.isDev, oneDir.ignore);
    }
  }
};

// watch client code changes
const watchClientPlugin = (saved, buildId = 'client') => {
  return {
    name: 'watchClientPlugin',
    setup(build) {
      build.onStart(async () => {
        coordinator.onBuildStart(buildId, 'client');
        await writeBuildTimeFiles(saved);
      });

      build.onEnd(async (res) => {
        // console.log(`Build meta data: `, res);
        console.log(`[dev-client:${saved.appName}] Build finished`);
        try {
          await clientProcessOnEnd(saved);
        } catch (err) {
          console.error(`[dev-client:${saved.appName}] clientProcessOnEnd error:`, err);
        }

        if (!saved.isDev && saved.isJsmap) {
          console.warn(`!!!!!!!!!! [dev-client:${saved.appName}] Souce Map is generated !!!!!!!!!!`);
        }
        coordinator.onBuildEnd(buildId, 'client');
      });
    },
  };
};

// plugin for conditional code logic
/*
#if MOBILE && DEV
console.log('this is mobile and dev');
#endif
*/
const ifPluginVars = {
  MOBILE: '',
  DEV: '',
};
const watchClient = async (saved, isDev, entryPoints, outbase, buildId = 'client') => {
  const cmd = isDev ? esbuild.context : esbuild.build;
  const ctx = await cmd({
    entryPoints,
    outdir: saved.outdir,
    outbase,
    // entryNames: '[name]-[hash]',
    platform: 'browser',
    sourcemap: isDev ? 'inline' : saved.isJsmap ? 'external' : false, // inline
    // "format" of the entry in lupine.json: esm for a bundle that exports, loaded with import(url)
    format: saved.format || 'iife',
    bundle: true,
    treeShaking: true,
    external: [...(saved.externals || [])],
    metafile: true,
    minify: !isDev,
    loader: {
      '.svg': 'text',
      '.glsl': 'text',
      '.html': 'text',
      '.png': 'file',
      '.jpg': 'file',
      '.jpeg': 'file',
      '.gif': 'file',
      '.webp': 'file',
      '.ico': 'file',
      '.woff': 'file',
      '.woff2': 'file',
      '.ttf': 'file',
      '.mp3': 'file',
      '.wav': 'file',
      // those of a native app ("nativeApp" of lupine.json)
      ...(saved.native?.loaders || {}),
      ...(saved.customLoaders || {}),
    },
    // name.web.tsx before name.tsx: the pages of a native app, and the parts of the api of lupine.native.core that a
    // browser does (src/web-parts.web.ts), in every site
    resolveExtensions: saved.native ? saved.native.resolveExtensions('web') : ['.web.tsx', '.tsx', '.web.ts', '.ts', '.web.jsx', '.jsx', '.web.js', '.js', '.css', '.json'],
    define: saved.define,
    assetNames: '/pub_assets/[name]-[hash]',
    publicPath: saved.outdirSub,
    jsxImportSource: 'lupine.web',
    jsx: 'automatic',
    target: ['chrome87'],
    plugins: [
      watchClientPlugin(saved, buildId),
      pluginIfelse(ifPluginVars),
      obfuscatePlugin(saved.isObfuscate, saved.skipObfuscateFiles || []),
    ],
  });

  isDev && (await ctx.watch());
  isDev && console.log(`[dev-client:${saved.appName}] Watching...`);
};

const watchApiPlugin = (saved, isDev, httpPort, buildId = 'api') => {
  return {
    name: 'watchApiPlugin',
    setup(build) {
      build.onStart(() => {
        coordinator.onBuildStart(buildId, 'api');
      });

      build.onEnd(async (res) => {
        console.log(`[dev-api:${saved.appName}] Build finished`);
        coordinator.onBuildEnd(buildId, 'api');
      });
    },
  };
};

const watchApi = async (saved, isDev, entryPoints, buildId = 'api') => {
  const cmd = isDev ? esbuild.context : esbuild.build;
  const ctx = await cmd({
    entryPoints,
    outdir: saved.outdirApi,
    // outbase,
    platform: 'node',
    sourcemap: isDev ? 'inline' : false, // inline
    format: 'cjs', // iife, cjs
    bundle: true,
    treeShaking: true,
    metafile: true,
    external: ['better-sqlite3', 'nodemailer', 'pdfkit', 'sharp', ...(saved.externals || [])],
    loader: {
      '.svg': 'text',
      '.glsl': 'text',
      '.png': 'file',
      '.gif': 'file',
      '.html': 'text',
      ...(saved.customLoaders || {}),
    },
    minify: !isDev,
    plugins: [watchApiPlugin(saved, isDev, saved.httpPort, buildId)],
  });

  isDev && (await ctx.watch());
  isDev && console.log(`[dev-api:${saved.appName}] Watching...`);
};

const watchMarkdownPlugin = (saved, buildId = 'markdown') => {
  return {
    name: 'watchMarkdownPlugin',
    setup(build) {
      build.onStart(() => {
        coordinator.onBuildStart(buildId, 'markdown');
      });

      build.onEnd(async (res) => {
        // console.log(`Build meta data: `, res);
        console.log(`[dev-markdown:${saved.appName}] Build finished`);
        try {
          await markdownProcessOnEnd(saved.markdownEntryPoints.indir, saved.markdownEntryPoints.outdir);
        } catch (err) {
          console.error(`[dev-markdown:${saved.appName}] markdownProcessOnEnd error:`, err);
        }
        coordinator.onBuildEnd(buildId, 'markdown');
      });
    },
  };
};

const watchMarkdown = async (saved, entryPoints, buildId = 'markdown') => {
  const cmd = saved.isDev ? esbuild.context : esbuild.build;
  const ctx = await cmd({
    entryPoints: [`${entryPoints.indir}/**/*.md`],
    outdir: entryPoints.outdir,
    write: false,
    loader: { '.md': 'empty' },
    plugins: [watchMarkdownPlugin({ ...saved, markdownEntryPoints: entryPoints }, buildId)],
  });

  saved.isDev && (await ctx.watch());
};

const watchAdditionalFiles = async (saved, entryPoints, buildId = 'additional') => {
  const cmd = saved.isDev ? esbuild.context : esbuild.build;
  const ctx = await cmd({
    entryPoints: entryPoints,
    outdir: 'dist/tmp',
    write: false,
    loader: { '.html': 'empty', '.css': 'empty', '.js': 'empty', '.md': 'empty' },
    plugins: [watchClientPlugin(saved, buildId)],
  });

  saved.isDev && (await ctx.watch());
};

// "{node_modules}/three/build/x.js" in copyFiles: in the node_modules folder of the app or above it, where the package is
const nodeModulesPath = (appDir, rest) => {
  const pkg = rest.split('/').slice(0, rest.startsWith('@') ? 2 : 1).join('/');
  for (let dir = path.resolve(appDir); ; dir = path.dirname(dir)) {
    if (require('fs').existsSync(path.join(dir, 'node_modules', pkg))) return path.join(dir, 'node_modules', rest);
    if (dir === path.dirname(dir)) return path.join(path.resolve(appDir), 'node_modules', rest);
  }
};

// Add Server, API, Client and additional files entry points to esbuild
const start = async () => {
  // Any code accessing process.env should be after loadEnv
  // process env files, "#!import .env" in .env file can be used to include another env file
  let envFile = process.argv.find((i) => i.startsWith('--env='))?.substring(6);
  // load env file, but don't overwrite existing env variables
  await loadEnv(envFile);

  // --deploy=<server>: sends what is built to a server (deploy.js), builds nothing
  if (process.argv.some((i) => i.startsWith('--deploy='))) return require('./deploy.js').start();
  // --release=<folder>: the apps are built into a folder for a server (release-dir.js)
  const releaseDir = process.argv.some((i) => i.startsWith('--release=')) ? require('./release-dir.js').prepare() : '';
  if (releaseDir && process.argv.includes('--dev=1')) throw new Error('--release builds for production: without --dev=1');

  const serverRootPathEnv = process.env['SERVER_ROOT_PATH'];
  if (!serverRootPathEnv) {
    // a project made from a template reads its keys from .env (#!import .env), copied from .env-sample at first
    const noEnv = !require('fs').existsSync('.env') && require('fs').existsSync('.env-sample');
    console.error(`SERVER_ROOT_PATH is not set (${envFile || 'no --env'})${noEnv ? ': there is no .env yet, make it with cp .env-sample .env' : ''}`);
    return 0;
  }
  const serverRootPath = path.resolve(serverRootPathEnv);
  await fs.mkdir(serverRootPath, { recursive: true });
  if (!(await pathExists(serverRootPath))) {
    console.error(`Can't create server root path: ${serverRootPath}`);
    return 0;
  }

  // command to start the server when source files are changed
  const npmCmd = process.argv.find((i) => i.startsWith('--cmd='))?.substring(6);
  const isDev = process.argv.find((i) => i === '--dev=1');
  const isMobile = process.argv.find((i) => i === '--mobile=1'); // when this changed, need to rebuild index.html
  const isObfuscate = !isDev && process.argv.find((i) => i === '--obfuscate=1');
  const isJsmap = process.argv.find((i) => i === '--jsmap=1');
  // this is for esbuild conditional compile
  ifPluginVars.DEV = isDev ? '1' : '';
  ifPluginVars.MOBILE = isMobile ? '1' : '';
  process.argv
    .filter((i) => i.startsWith('--if-defs='))
    .forEach((arg) => {
      arg
        .substring(10)
        .split(',')
        .forEach((item) => {
          if (!item) return;
          const eqIdx = item.indexOf('=');
          if (eqIdx >= 0) {
            const key = item.substring(0, eqIdx).trim();
            const val = item.substring(eqIdx + 1).trim();
            if (key) ifPluginVars[key] = val;
          } else {
            const key = item.trim();
            if (key) ifPluginVars[key] = '1';
          }
        });
    });

  // All apps should be defined in .env file like this:
  // APPS=domain1.com,domain2.com
  const appsArg = process.argv.find((i) => i.startsWith('--apps='))?.substring(7);
  const apps = (appsArg || process.env['APPS'] || '').split(',');

  const httpPort = process.env['HTTP_PORT'];
  const httpsPort = process.env['HTTPS_PORT'];
  const globalExternals = new Set();

  coordinator.init({ isDev, npmCmd, httpPort, httpsPort });

  const watchTasks = [];

  for (const app of apps) {
    if (!app) continue;
    const appJson = `apps/${app}/lupine.json`;
    const additionalFiles = [];
    const appCfg = await readJson(appJson);
    const appName = appCfg['name'];
    const appDir = path.dirname(appJson);
    if (appCfg['watchFiles']) {
      appCfg['watchFiles'].forEach((item) => additionalFiles.push(`${appDir}/${item}`));
    }
    if (appCfg['externals']) {
      appCfg['externals'].forEach((item) => globalExternals.add(item));
    }

    // "nativeApp": the folder of a native app (lupine.native) that the web entries import. Its build settings come
    // from lupine.native.core (installed for the app): file loaders, .web.tsx first, the constants.
    const nativeDir = appCfg['nativeApp'] ? path.resolve(appDir, appCfg['nativeApp']) : '';
    const native = nativeDir ? require(require.resolve('lupine.native.core/build', { paths: [nativeDir] })) : undefined;
    // process.env.NODE_ENV, APP_VARIANT, APP_VERSION, APP_BUILD in the web code (as in native apps); the version of
    // the package.json of the native app, otherwise of web/
    const appPackage = await readJson(nativeDir ? `${nativeDir}/package.json` : `${appDir}/web/package.json`).catch(() => ({}));
    const nodeEnv = process.env['NODE_ENV'] || (isDev ? 'development' : 'production');
    const version = appPackage.version || '0.0.0';
    const appBuild = appPackage.lupineNative?.build || 1;
    const define = native
      ? native.defines({ nodeEnv, version, build: appBuild, webEnv: native.webEnvOf(process.env, appName) })
      : { 'process.env.NODE_ENV': JSON.stringify(nodeEnv), APP_VARIANT: '""', APP_VERSION: JSON.stringify(version), APP_BUILD: String(appBuild) };

    const outdirWeb = `${serverRootPath}/${appName}_web`;
    const outdirApi = `${serverRootPath}/${appName}_api`;
    const outdirData = `${serverRootPath}/${appName}_data`;
    if (!isDev) {
      console.log(`[dev] Removing old building files:`);
      console.log(`[dev]  ${outdirWeb}`);
      console.log(`[dev]  ${outdirApi}`);
      await fs.rm(outdirWeb, { recursive: true, force: true });
      await fs.rm(outdirApi, { recursive: true, force: true });
    }

    // create data folder
    await fs.mkdir(outdirData, { recursive: true });

    const saved = {
      isDev,
      isMobile,
      isObfuscate,
      isJsmap,
      defaultThemeName: 'light',
      appName,
      appDir,
      webVersionFile: appCfg['webVersionFile'],
      skipObfuscateFiles: (appCfg['skipObfuscateFiles'] || []).map((p) => path.normalize(p)),
      httpPort,
      serverRoot: serverRootPath,
      outdirWeb,
      outdirApi,
      outdirData,
      customLoaders: appCfg['customLoaders'] || {},
      native,
      define,
      externals: appCfg['externals'] || [],
      copyFiles: (appCfg['copyFiles'] || []).reduce((acc, item) => {
        const env = item.env || 'all'; // default all
        if (env === 'web' && isMobile) return acc;
        if (env === 'mobile' && !isMobile) return acc;

        if (!item.to.startsWith('web/') && !item.to.startsWith('api/') && !item.to.startsWith('data/')) {
          console.warn(
            `[dev] Warning: Skipping copyFiles item. 'to' must start with 'web/', 'api/', or 'data/'. Invalid config: ${item.to}`
          );
          return acc;
        }
        acc.push({
          from: item.from.startsWith('{node_modules}/')
            ? nodeModulesPath(appDir, item.from.slice('{node_modules}/'.length))
            : `${appDir}/${item.from}`,
          to: `${serverRootPath}/${appName}_${item.to}`,
          ignore: item.ignore ? (isMobile ? item.ignore.mobile : item.ignore.web) : null,
        });
        return acc;
      }, []),
    };

    // the pages made from markdown first (and waited for): the client bundles import them, and otherwise a build would have
    // those of the run before. In dev, watchMarkdown below makes them again when a .md file changes.
    if (appCfg['markdownEntryPoints']) {
      await markdownProcessOnEnd(`${appDir}/${appCfg['markdownEntryPoints'].indir}`, `${appDir}/${appCfg['markdownEntryPoints'].outdir}`);
    }
    appCfg['webEntryPoints'].forEach((item, index) => {
      const env = item.env || 'all';
      if (env === 'web' && isMobile) return;
      if (env === 'mobile' && !isMobile) return;

      const entryPoint = `${appDir}/${item.index}`;
      const indexHtml = item.html ? `${appDir}/${item.html}` : undefined;
      const buildId = `client:${appName}:${item.outdir || index}`;
      watchTasks.push(
        watchClient(
          {
            ...saved,
            outdirSub: item.outdir,
            outdir: `${serverRootPath}/${appName}_web/` + item.outdir,
            indexHtml,
            format: item.format,
            copyFiles: [],
          },
          isDev,
          [entryPoint],
          path.dirname(entryPoint),
          buildId
        )
      );
      if (indexHtml) additionalFiles.push(indexHtml);
    });

    // without "apiEntryPoint": one that serves the web files and renders the pages (dev/default-api.ts)
    const entryPointApi = appCfg['apiEntryPoint'] ? `${appDir}/${appCfg['apiEntryPoint']}` : { in: path.join(__dirname, 'default-api.ts'), out: 'index' };
    watchTasks.push(watchApi(saved, isDev, [entryPointApi], `api:${appName}`));
    if (appCfg['markdownEntryPoints']) {
      const markdownEntryPoints = {
        indir: `${appDir}/${appCfg['markdownEntryPoints'].indir}`,
        outdir: `${appDir}/${appCfg['markdownEntryPoints'].outdir}`,
      };
      watchTasks.push(watchMarkdown(saved, markdownEntryPoints, `markdown:${appName}`));
    }
    if (additionalFiles.length > 0) {
      // when some resources are changed, need to run command or refresh the server
      watchTasks.push(watchAdditionalFiles(saved, additionalFiles, `additional:${appName}`));
    }
  }

  const allExternals = Array.from(globalExternals);
  watchTasks.push(watchServer(isDev, npmCmd, httpPort, serverRootPath, allExternals));
  watchTasks.push(watchServerLoader(isDev, npmCmd, httpPort, serverRootPath));

  await Promise.all(watchTasks);
  if (releaseDir) await require('./release-dir.js').finish(releaseDir, envFile, apps.filter(Boolean));

  if (isDev) {
    await coordinator.startInitialServer();
    coordinator.setInitialized(true);
  }
};
exports.start = start;
exports.coordinator = coordinator;
