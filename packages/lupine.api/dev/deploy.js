// lupine-build --deploy=<server>: sends what is built (SERVER_ROOT_PATH) to a server, through the endpoints of its Release
// page (/api/admin/release/byClient...). It only sends: the server keeps running; restart it (or refresh the cache) on
// its Release page when you have checked it.
//
//   lupine-build --env=.env.production --deploy=https://example.com --app=my-app [--to=remote-app]
//                [--parts=web,api] [--backup]
//     parts: web (all files of <app>_web), api (<app>_api/index.js), server (server/index.js, server-loader.js),
//            env (.env, .env.production; the server's own settings are replaced!). Default: web,api
//     --env-dir=<folder>: the env files of the server kept in another folder (default: the project's);
//     --env-files=.env,.env.development: these instead (a server that is a test server: .env.development opens the
//     debug tools, the mock payments and such to whoever reaches it)
//     --backup: the server keeps a copy of a file it replaces (<file>.bak-<time>; not for web files)
//     --release=<folder>: send what `lupine-build --release=<folder>` built (a production build); default: SERVER_ROOT_PATH
//
//   lupine-build --env=.env.production --deploy=https://example.com --put=<local file> --to=web:/assets/logo.png
//                [--overwrite]
//     one file into a folder of the app of that address: web, data, log (server, project: only with
//     DEV_ENABLE_FILES=true on the server; machine, the root folder of the server: only with TEMPORARY_DEV_ADMIN); an
//     existing file only with --overwrite
//
// The address: the domain of the app (the server finds the app by it), e.g. https://example.com. http:// only for this
// machine (localhost, 127.0.0.1), and the certificate of the server is always checked: the key goes with every request.
// --insecure: http:// to another machine, or NODE_TLS_REJECT_UNAUTHORIZED=0 (keep that in .env.development only).
// The key: --token-file=<file> (its first line; keep it out of git) or RELEASE_TOKEN in the environment (or in .env,
// which git ignores; never in .env.production, which is in git): a token of the server's Access tokens page, or
// <DEV_ADMIN_USER>:<password>. Never on the command line.
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const argOf = (name) => process.argv.find((i) => i.startsWith(`--${name}=`))?.substring(name.length + 3);
const skip = (f) => /\.(map|tmp)$/.test(f) || f.endsWith('.DS_Store');
const chunkSize = 1024 * 500;

const tokenOf = () => {
  const file = argOf('token-file');
  if (file) return fs.readFileSync(file, 'utf8').split(/\r?\n/)[0].trim();
  return (process.env['RELEASE_TOKEN'] || '').trim();
};

/**
 * A POST to the server. A redirect is not followed: a 307 would send all of it on (the key, the code, the .env), also to
 * another host. The address of --deploy has to be the last one.
 */
const post = async (url, body) => {
  const res = await fetch(url, { method: 'POST', body, redirect: 'manual' });
  if (res.status >= 300 && res.status < 400) {
    let to = String(res.headers.get('location') || '?');
    try {
      to = new URL(to, url).origin;
    } catch {}
    throw new Error(`${new URL(url).origin} sends on to ${to} (${res.status}): nothing was sent there. If that is the address of the app, use it in --deploy=`);
  }
  return res;
};

/** Sends one file in parts of 500 KB (js, css, html over 10 KB: gzip), as the Release page does. */
const sendFile = async (url, base, file, fields, log) => {
  const content = fs.readFileSync(file);
  let body = content;
  const isCompressed = content.length > 1024 * 10 && /\.(js|css|html)$/.test(file);
  if (isCompressed) body = zlib.gzipSync(content);
  const totalChunks = Math.max(1, Math.ceil(body.length / chunkSize));
  for (let index = 0; index < totalChunks; index++) {
    const header = JSON.stringify({ ...base, ...fields, index, totalChunks, size: content.length, isCompressed }) + '\n\n';
    const chunk = body.subarray(index * chunkSize, (index + 1) * chunkSize);
    const res = await post(url + '/api/admin/release/byClientUpdate', Buffer.concat([Buffer.from(header), chunk]));
    const text = await res.text();
    let result;
    try {
      result = JSON.parse(text);
    } catch {
      result = { status: 'error', message: `${res.status}: not an answer of the Release endpoint (an address of another app?)` };
    }
    if (result.status !== 'ok') throw new Error(`${path.basename(file)}: ${result.message}`);
  }
  log(`  ${path.relative('.', file)} (${(content.length / 1024).toFixed(1)} KB)`);
};

const filesIn = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile() && !skip(d.name))
        .map((d) => path.join(d.parentPath ?? d.path, d.name))
        .sort()
    : [];

const start = async () => {
  let url = argOf('deploy') || '';
  if (!/^https?:\/\/[^/]+/.test(url)) throw new Error('--deploy=<server>: http(s)://domain[:port] of the app');
  url = url.replace(/\/+$/, '');
  // the key goes with every request: only over a checked connection
  const insecure = process.argv.includes('--insecure');
  const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(url);
  if (url.startsWith('http:') && !local && !insecure) throw new Error(`${url}: the key would go unencrypted (https://, or --insecure)`);
  if (process.env['NODE_TLS_REJECT_UNAUTHORIZED'] === '0' && !insecure) {
    throw new Error(
      'NODE_TLS_REJECT_UNAUTHORIZED=0 (from the --env file and what it imports?): the certificate of the server would not be checked. ' +
        'Keep it in .env.development only, or --insecure'
    );
  }
  const accessToken = tokenOf();
  if (!accessToken) throw new Error('no key: RELEASE_TOKEN (environment or the --env file), or --token-file=<file>');
  const log = (s) => console.log(`[deploy] ${s}`);
  const base = { accessToken, targetUrl: url };

  // the key and the server, before anything is sent
  const check = await post(url + '/api/admin/release/byClientCheck', JSON.stringify(base))
    .then((r) => r.text())
    .catch((e) => JSON.stringify({ status: 'error', message: e.message }));
  let checked;
  try {
    checked = JSON.parse(check);
  } catch {
    checked = { status: 'error', message: 'not an answer of the Release endpoint (an address of another app?)' };
  }
  if (checked.status !== 'ok') throw new Error(`${url}: ${checked.message}`);

  // one file
  const put = argOf('put');
  if (put) {
    const to = argOf('to') || '';
    const colon = to.indexOf(':');
    if (colon <= 0 || !to.substring(colon + 1)) throw new Error('--put=<file> --to=<web|data|log|server|project|machine>:<path>');
    if (!fs.statSync(put).isFile()) throw new Error(`${put} is not a file`);
    log(`${url} ${to}`);
    await sendFile(url, base, path.resolve(put), { chkOption: 'file', root: to.substring(0, colon), path: to.substring(colon + 1), overwrite: process.argv.includes('--overwrite') }, log);
    log('done');
    return;
  }

  // an app
  const app = argOf('app');
  if (!app) throw new Error('--app=<app> (and --to=<app on the server> when its name is different there)');
  const toList = argOf('to') || app;
  const parts = (argOf('parts') || 'web,api').split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = parts.filter((p) => !['web', 'api', 'server', 'env'].includes(p));
  if (unknown.length) throw new Error(`--parts: web, api, server, env (not ${unknown.join(', ')})`);
  // --release=<folder>: what lupine-build --release built there; otherwise SERVER_ROOT_PATH of the project
  const release = argOf('release');
  const serverRoot = release ? path.join(path.resolve(release), 'dist/server_root') : path.resolve(process.env['SERVER_ROOT_PATH'] || 'dist/server_root');
  log(`from ${path.relative('.', serverRoot) || '.'}`);
  const fields = { fromList: app, toList, chkBackup: process.argv.includes('--backup') };
  log(`${app} -> ${url}${toList !== app ? ` (${toList})` : ''}: ${parts.join(', ')}`);

  // the same order as the Release page: env, web, api, the server last
  if (parts.includes('env')) {
    const envDir = path.resolve(argOf('env-dir') || '.');
    const envFiles = (argOf('env-files') || '.env,.env.production').split(',').map((f) => f.trim()).filter(Boolean);
    for (const f of envFiles) {
      if (!/^\.env(\.[A-Za-z0-9_-]+)?$/.test(f)) throw new Error(`--env-files: .env or .env.<name> (not ${f})`);
      await sendFile(url, base, path.join(envDir, f), { ...fields, chkOption: f }, log);
    }
  }
  if (parts.includes('web')) {
    const web = path.join(serverRoot, app + '_web');
    const files = filesIn(web);
    if (!files.length) throw new Error(`nothing built in ${web}`);
    for (const f of files) {
      // no backup of web files: the copy would be public on the site
      await sendFile(url, base, f, { ...fields, chkBackup: false, chkOption: 'web-sub', webSub: path.relative(web, f).replace(/\\/g, '/') }, log);
    }
  }
  if (parts.includes('api')) await sendFile(url, base, path.join(serverRoot, app + '_api', 'index.js'), { ...fields, chkOption: 'api' }, log);
  if (parts.includes('server')) {
    await sendFile(url, base, path.join(serverRoot, 'server', 'index.js'), { ...fields, chkOption: 'server' }, log);
    await sendFile(url, base, path.join(serverRoot, 'server', 'server-loader.js'), { ...fields, chkOption: 'server-loader' }, log);
  }
  log('done. The server still runs the old code: restart it (api, server) or refresh the cache (web) on its Release page.');
};

module.exports = { start };
