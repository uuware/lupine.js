// lupine-build --release=<folder>: a folder with what a server needs to run the apps (no sources, no development
// packages). Copy it to the server, `npm install --omit=dev`, `npm run start-production`. Later updates: the Release page
// of the admin, or `lupine-build --deploy=<server>` (deploy.js).
//
//   <folder>/
//     dist/server_root/    server, <app>_web, <app>_api, <app>_data   (built here, with the --env file)
//     .env, .env.production, the file of --env                      (copied when they are not there yet)
//     certificates of SSL_KEY_PATH / SSL_CRT_PATH (relative paths)  (copied when they are not there yet; certs/ when
//                                                                    they are outside of the project)
//     package.json                                                  (start-production, the packages the bundles need)
//     the log folder (LOG_FOLDER, and dist/log of the Release page)
//
// The files that the server already has (env files, certificates, _data) are never replaced, so the same folder can be
// built again. --set=KEY=VALUE (more than one: --set=A=1 --set=B=2) changes these lines of <folder>/.env, e.g. the ports
// for a test on the same computer: --set=HTTP_PORT=11085 --set=HTTPS_PORT=11086 --set=BIND_IP=127.0.0.1
const path = require('path');
const fs = require('fs');
const { builtinModules } = require('module');

const argOf = (name) => process.argv.find((i) => i.startsWith(`--${name}=`))?.substring(name.length + 3);

/** Before the build (after loadEnv): the apps are built into <folder>/<SERVER_ROOT_PATH>. Returns the folder. */
const prepare = () => {
  const target = path.resolve(argOf('release'));
  const root = process.env['SERVER_ROOT_PATH'] || 'dist/server_root';
  if (path.isAbsolute(root)) {
    console.warn(`[release] SERVER_ROOT_PATH is an absolute path: the apps go to ${path.join(target, 'dist/server_root')}; change it in ${target}/.env`);
  }
  const cwd = path.resolve('.');
  if (target === cwd || cwd.startsWith(target + path.sep)) throw new Error(`[release] ${target} can't be the project or above it`);
  process.env['SERVER_ROOT_PATH'] = path.join(target, path.isAbsolute(root) ? 'dist/server_root' : root);
  return target;
};

// mode: of a file with secrets (env files, the SSL key), 0o600: cpSync keeps the mode of the project's file (often 644
// or 666), and the folder goes to a server
const copyIfMissing = (from, to, what, mode) => {
  if (fs.existsSync(to)) {
    if (mode && (fs.statSync(to).mode & 0o077) !== 0) fs.chmodSync(to, mode);
    return console.log(`[release]  kept ${what} (already there)`);
  }
  if (!fs.existsSync(from)) return console.log(`[release]  no ${what} in the project`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  if (mode) fs.chmodSync(to, mode);
  console.log(`[release]  copied ${what}`);
};

// the packages that the bundles load at run time (require("x") that isn't part of Node)
const packagesOf = (serverRoot) => {
  const names = new Set();
  const builtins = new Set(builtinModules);
  for (const dir of fs.readdirSync(serverRoot)) {
    if (dir !== 'server' && !dir.endsWith('_api')) continue;
    for (const f of fs.readdirSync(path.join(serverRoot, dir))) {
      if (!f.endsWith('.js')) continue;
      const text = fs.readFileSync(path.join(serverRoot, dir, f), 'utf8');
      for (const m of text.matchAll(/require\(["']([^"'./][^"']*)["']\)/g)) {
        const name = m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0];
        if (!name.startsWith('node:') && !builtins.has(name)) names.add(name);
      }
    }
  }
  return [...names].sort();
};
const versionOf = (name, apps) => {
  // an app's own packages may sit in apps/<app>/api/node_modules (a workspace that npm did not hoist)
  for (const dir of ['.', ...apps.flatMap((a) => [`apps/${a}/api`, `apps/${a}/web`, `apps/${a}`])]) {
    for (let d = path.resolve(dir); ; d = path.dirname(d)) {
      const f = path.join(d, 'node_modules', name, 'package.json');
      if (fs.existsSync(f)) return '^' + JSON.parse(fs.readFileSync(f, 'utf8')).version;
      if (d === path.dirname(d)) break;
    }
  }
  return '';
};

// the drivers of the databases: only the ones of DB_TYPE / DB_TYPE:<app> (default sqlite) go into package.json
const dbDrivers = { 'better-sqlite3': ['sqlite'], mysql2: ['mysql', 'mariadb'], oracledb: ['oracle'], mssql: ['sqlserver', 'mssql'], pg: ['postgres', 'postgresql', 'pg'] };
const dbTypes = (apps) =>
  new Set(apps.map((a) => (process.env[`DB_TYPE:${a}`] || process.env['DB_TYPE'] || 'sqlite').trim().toLowerCase()));

/** After the build: env files, certificates, package.json, log folders. */
const finish = async (target, envFile, apps) => {
  console.log(`[release] ${target}`);
  // (not .env.development: a server started with it would have the debug tools and the mock payments open)
  const envFiles = new Set(['.env', '.env.production']);
  if (envFile) envFiles.add(path.relative('.', path.resolve(envFile)));
  // a file outside of the project goes into the folder all the same, never beside it
  const outside = (f) => f.startsWith('..') || path.isAbsolute(f);
  for (const f of envFiles) copyIfMissing(path.resolve(f), path.join(target, outside(f) ? path.basename(f) : f), f, 0o600);

  // --set=KEY=VALUE: lines of <folder>/.env
  const sets = process.argv.filter((i) => i.startsWith('--set=')).map((i) => i.substring(6));
  if (sets.length && fs.existsSync(path.join(target, '.env'))) {
    let text = fs.readFileSync(path.join(target, '.env'), 'utf8');
    for (const s of sets) {
      const eq = s.indexOf('=');
      const key = s.substring(0, eq);
      if (eq <= 0 || !/^[A-Za-z0-9_.:-]+$/.test(key)) throw new Error(`[release] --set=${key}...: KEY=VALUE`);
      const line = new RegExp(`^${key.replace(/[.]/g, '\\.')}=.*$`, 'm');
      text = line.test(text) ? text.replace(line, () => s) : text.replace(/\n?$/, `\n${s}\n`);
      console.log(`[release]  .env: ${key} set`);
    }
    fs.writeFileSync(path.join(target, '.env'), text);
  }

  // certificates (relative paths: the same place in the folder)
  for (const key of Object.keys(process.env).filter((k) => /^SSL_(KEY|CRT)_PATH(:|$)/.test(k))) {
    const file = process.env[key];
    const mode = /^SSL_KEY/.test(key) ? 0o600 : undefined;
    if (file && !path.isAbsolute(file) && outside(path.normalize(file))) {
      const to = `certs/${path.basename(file)}`;
      copyIfMissing(path.resolve(file), path.join(target, to), key, mode);
      console.log(`[release]  ${key} was outside of the project: set ${key}=${to} in the .env of ${target}`);
    } else if (file && !path.isAbsolute(file)) copyIfMissing(path.resolve(file), path.join(target, file), key, mode);
    else if (file) console.log(`[release]  ${key} is an absolute path: put the file there on the server`);
  }

  // log folders: LOG_FOLDER, and <server root>/../log (the Release page reads it)
  const serverRoot = process.env['SERVER_ROOT_PATH'];
  const logFolder = process.env['LOG_FOLDER'];
  if (logFolder && !path.isAbsolute(logFolder)) fs.mkdirSync(path.join(target, logFolder), { recursive: true });
  fs.mkdirSync(path.resolve(serverRoot, '../log'), { recursive: true });

  // package.json: start-production and the packages of the bundles; what is there already is kept
  const pkgFile = path.join(target, 'package.json');
  const pkg = fs.existsSync(pkgFile) ? JSON.parse(fs.readFileSync(pkgFile, 'utf8')) : { name: path.basename(target), private: true };
  const loader = path.relative(target, path.join(serverRoot, 'server/server-loader.js')).replace(/\\/g, '/');
  pkg.scripts = { 'start-production': `node ${loader} --env=.env.production`, ...(pkg.scripts || {}) };
  pkg.dependencies = pkg.dependencies || {};
  const missing = [];
  const types = dbTypes(apps);
  const otherDb = [];
  for (const name of packagesOf(serverRoot)) {
    if (dbDrivers[name] && !dbDrivers[name].some((t) => types.has(t))) {
      otherDb.push(`${name} (DB_TYPE=${dbDrivers[name][0]})`);
      continue;
    }
    const version = versionOf(name, apps);
    if (version) pkg.dependencies[name] = pkg.dependencies[name] || version;
    else missing.push(name);
  }
  pkg.engines = pkg.engines || { node: '>= 20' };
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`[release]  package.json: ${Object.keys(pkg.dependencies).join(', ') || 'no packages'}`);
  if (otherDb.length) console.log(`[release]  drivers of other databases, left out: ${otherDb.join(', ')}`);
  if (missing.length) console.log(`[release]  not installed here, left out (optional ones are loaded only when used): ${missing.join(', ')}`);
  console.log(`[release] next: copy ${target} to the server, then there: npm install --omit=dev && npm run start-production`);
};

module.exports = { prepare, finish };
