// lupine-backup: backups of a whole site (the database, the folders of the data such as the media, a manifest with
// checksums) from the command line, as Backups › The whole site of the admin does them.
//
//   lupine-backup make --site=https://shop.example.com [--targets=local,s3] [--out=backups] [--offline[=false]]
//                      [--message=… | --message-en=… --message-zh=…]
//   lupine-backup list --site=… [--target=s3]
//   lupine-backup download <name> --site=… [--target=s3] [--out=.]
//   lupine-backup restore <file or name> --site=… [--target=s3] --yes
//   lupine-backup schedule --site=… [--on=true] [--time=03:30] [--days=0,1,2,3,4,5,6] [--tz=Asia/Shanghai] [--keep=7]
//                          [--targets=local,s3] [--offline=true|false] [--message=…]
//
// make      a backup now, to the targets (default: those of the schedule); --out: and its file into this folder.
//           --offline: the site is closed to visitors while it is made (default: as the schedule says, on);
//           --offline=false keeps it open. --message: what visitors see then (--message-<lang>: in a language)
// list      the backups of a target (default local: the folder backups of the data on the server)
// download  one of them into --out
// restore   a file of this computer (sent to the server first) or the name of a backup on the server (--target: in
//           a target, fetched first): the tables and the folders of the site are replaced. --yes is needed.
// schedule  shows it, or changes what is given
//
// The key of the site, as lupine-build --deploy has it: a token of the Access tokens page of the admin, or
// <DEV_ADMIN_USER>:<password>. From --token-file=<file> (its first line), or RELEASE_TOKEN (or DEV_ADMIN_TOKEN) of the
// --env file (KEY:<app> before KEY, --app=<name>), or of the environment. Never on the command line. It goes only over
// https:// (or to this computer); --insecure: http:// to another one.

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const args = {};
const rest = [];
for (const a of process.argv.slice(3)) {
  if (!a.startsWith('--')) rest.push(a);
  else {
    const i = a.indexOf('=');
    if (i < 0) args[a.slice(2)] = 'true';
    else args[a.slice(2, i)] = a.slice(i + 1);
  }
}
const command = process.argv[2];
const SITE_NAME = /^[A-Za-z0-9_][\w-]*-site-\d{8}-\d{6}-\d{3}\.tar\.gz$/;

const usage = () => {
  console.log(
    'Usage: lupine-backup make --site=https://… [--targets=local,s3] [--out=folder] [--offline[=false]] [--message=…]\n' +
      '                          [--env=.env | --token-file=file]\n' +
      '       lupine-backup list --site=https://… [--target=local]\n' +
      '       lupine-backup download <name> --site=https://… [--target=local] [--out=.]\n' +
      '       lupine-backup restore <file or name> --site=https://… [--target=local] --yes\n' +
      '       lupine-backup schedule --site=https://… [--on=true|false] [--time=03:30] [--days=0,1,…,6] [--tz=…] [--keep=7] [--targets=local,s3]'
  );
  process.exit(1);
};

/** a key of a .env file (KEY:<app> before KEY), without printing it */
const envKey = (file, key, app) => {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const get = (k) => {
    for (const line of lines) {
      const m = /^\s*([^#=\s]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && m[1] === k) return m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
    return '';
  };
  return (app && get(`${key}:${app}`)) || get(key);
};

const siteKey = (site) => {
  const app = args.app || '';
  let key = '';
  if (args['token-file']) key = fs.readFileSync(path.resolve(args['token-file']), 'utf8').split(/\r?\n/)[0].trim();
  else if (args.env) key = envKey(path.resolve(args.env), 'RELEASE_TOKEN', app) || envKey(path.resolve(args.env), 'DEV_ADMIN_TOKEN', app);
  key = key || (process.env.RELEASE_TOKEN || process.env.DEV_ADMIN_TOKEN || '').trim();
  if (!key) throw new Error('No key: RELEASE_TOKEN (of --env=<.env> or of the environment) or --token-file=<file>: a token of the Access tokens page of the site, or <DEV_ADMIN_USER>:<password>.');
  const u = new URL(site);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || u.hostname.endsWith('.localhost');
  if (u.protocol !== 'https:' && !local && args.insecure !== 'true') throw new Error(`${u.origin}: the key would go unencrypted (https://, or --insecure)`);
  return key;
};

/** a request to the site (a name under .localhost is this computer, asked by its name); body: object (JSON) or Buffer */
const request = (method, pathname, { body, query, key, toFile } = {}) =>
  new Promise((resolve, reject) => {
    const u = new URL(pathname, args.site);
    for (const [k, v] of Object.entries(query || {})) u.searchParams.set(k, String(v));
    const local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
    const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const headers = { host: u.host, authorization: `Bearer ${key}`, 'user-agent': 'lupine-backup' };
    if (data) {
      headers['content-type'] = Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json';
      headers['content-length'] = data.length;
    }
    const req = (u.protocol === 'https:' ? https : http).request(
      { protocol: u.protocol, hostname: local ? '127.0.0.1' : u.hostname, port: u.port, path: u.pathname + u.search, method, headers, ...(local ? { servername: u.hostname } : {}) },
      (res) => {
        if (toFile && res.statusCode === 200 && /gzip|octet/.test(String(res.headers['content-type']))) {
          const part = toFile + '.part';
          const out = fs.createWriteStream(part, { mode: 0o600 });
          res.pipe(out);
          out.on('finish', () => {
            fs.renameSync(part, toFile);
            resolve({ status: 'ok', file: toFile });
          });
          out.on('error', reject);
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json;
          try {
            json = JSON.parse(text);
          } catch {
            return reject(new Error(`${u.origin} answered ${res.statusCode}: ${text.slice(0, 200)}`));
          }
          if (json.status !== 'ok') return reject(new Error(json.message || `${res.statusCode}`));
          resolve(json);
        });
      }
    );
    req.setTimeout(10 * 60 * 1000, () => req.destroy(new Error('No answer in 10 minutes.')));
    req.on('error', reject);
    req.end(data || undefined);
  });

const api = (p) => '/api/admin/site-backup' + p;
const mb = (n) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** waits for a run to end */
const waitFor = async (id, key) => {
  for (let i = 0; ; i++) {
    await new Promise((r) => setTimeout(r, Math.min(5000, 500 + i * 250)));
    const { run } = await request('GET', api('/run'), { query: { id }, key });
    if (run.status !== 'running') return run;
  }
};

const show = (run) => {
  console.log(`${run.kind} ${run.status}${run.name ? ': ' + run.name : ''}${run.size ? ` (${mb(run.size)}, ${run.files} files)` : ''}`);
  for (const t of run.targets || []) console.log(`  ${t.label ? `${t.label} (${t.target})` : t.target}: ${t.ok ? 'ok' : t.error}`);
  if (run.error) console.log('  ' + run.error);
};

const download = async (name, target, key) => {
  // the name comes from the server: only that of a backup, never a path (../../.zshrc)
  if (!SITE_NAME.test(String(name))) throw new Error(`${JSON.stringify(name)}: not the name of a backup of a site (<app>-site-<time>.tar.gz)`);
  const out = path.resolve(args.out || '.');
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, name);
  if (fs.existsSync(file)) throw new Error(`${file} is there already: remove it, or --out=<another folder>`);
  await request('GET', api('/download'), { query: { name, target }, key, toFile: file });
  console.log(`saved ${file} (${mb(fs.statSync(file).size)})`);
};

const main = async () => {
  if (!['make', 'list', 'download', 'restore', 'schedule'].includes(command) || !args.site) usage();
  const key = siteKey(args.site);
  if (command === 'make') {
    const targets = args.targets ? args.targets.split(',').map((s) => s.trim()) : undefined;
    const body = { targets };
    if (args.offline !== undefined) body.offline = args.offline !== 'false';
    const messages = {};
    if (args.message) messages.en = args.message;
    for (const k of Object.keys(args)) if (/^message-[a-z]{2,3}$/i.test(k)) messages[k.slice(8).toLowerCase()] = args[k];
    if (Object.keys(messages).length) body.messages = messages;
    const { run } = await request('POST', api('/make'), { body, key });
    console.log(`making ${run.id} …`);
    const done = await waitFor(run.id, key);
    show(done);
    if (done.status === 'failed') process.exit(1);
    if (args.out) {
      const from = (done.targets || []).find((t) => t.ok && t.target === 'local') || (done.targets || []).find((t) => t.ok);
      if (!from) throw new Error('the backup is in no place it could be fetched from (see above)');
      await download(done.name, from.target, key);
    }
    return;
  }
  if (command === 'list') {
    const { rows } = await request('POST', api('/list'), { body: { target: args.target || 'local' }, key });
    for (const r of rows) console.log(`${r.name}  ${mb(r.size)}  ${new Date(r.mtime).toISOString()}`);
    if (!rows.length) console.log('(none)');
    return;
  }
  if (command === 'download') {
    if (!rest[0]) usage();
    await download(rest[0], args.target || 'local', key);
    return;
  }
  if (command === 'schedule') {
    const change = {};
    if (args.on !== undefined) change.on = args.on === 'true';
    if (args.time) change.time = args.time;
    if (args.days) change.days = args.days.split(',').map(Number);
    if (args.tz) change.tz = args.tz;
    if (args.keep) change.keep = Number(args.keep);
    if (args.targets) change.targets = args.targets.split(',').map((s) => s.trim());
    if (args.offline !== undefined) change.offline = args.offline !== 'false';
    if (args.message) change.messages = { en: args.message };
    const r = Object.keys(change).length ? await request('POST', api('/schedule'), { body: change, key }) : await request('GET', api('/state'), { key });
    console.log(JSON.stringify(r.schedule, null, 2));
    return;
  }
  // restore
  const given = rest[0];
  if (!given) usage();
  if (args.yes !== 'true') throw new Error('A restore replaces the tables and the folders of the site: add --yes');
  let name = path.basename(given);
  if (fs.existsSync(given) && fs.statSync(given).isFile()) {
    if (!SITE_NAME.test(name)) throw new Error(`${name}: the name of a backup of a site (<app>-site-<time>.tar.gz)`);
    const total = fs.statSync(given).size;
    const fd = fs.openSync(given, 'r');
    const CHUNK = 4 * 1024 * 1024;
    try {
      for (let offset = 0; offset < total; offset += CHUNK) {
        const buf = Buffer.alloc(Math.min(CHUNK, total - offset));
        fs.readSync(fd, buf, 0, buf.length, offset);
        const r = await request('POST', api('/upload'), { query: { name, offset, total }, body: buf, key });
        if (r.exists) {
          console.log(`${name} is on the server already`);
          break;
        }
        process.stdout.write(`\rsent ${mb(offset + buf.length)} of ${mb(total)}`);
      }
    } finally {
      fs.closeSync(fd);
    }
    process.stdout.write('\n');
  } else if (!SITE_NAME.test(name)) throw new Error(`${given}: no such file, nor the name of a backup`);
  const { run } = await request('POST', api('/restore'), { body: { name, confirm: 'REPLACE', target: args.target }, key });
  console.log(`restoring ${name} …`);
  const done = await waitFor(run.id, key);
  show(done);
  if (done.report) console.log(JSON.stringify(done.report, null, 2));
  if (done.status !== 'ok') process.exit(1);
};

module.exports.start = () =>
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
