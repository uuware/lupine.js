#!/usr/bin/env node
// lupine-cms export: the pages of a running site as files in a folder (GitHub Pages: docs/ of the repository), the same
// as Site › Pages › Export as a static site does as a zip. Asked as a visitor: published pages that everybody may see.
//
//   lupine-cms export --site=http://127.0.0.1:11080 --out=docs --base=/my-repository [--url=https://me.github.io]
//                     [--from=/,/docs] [--langs=en,zh] [--follow=0] [--force]
//
// --site    the address of the running server (a host *.localhost is asked at 127.0.0.1, with its name); without it
//           http://127.0.0.1:<HTTP_PORT of --env, default .env>
// --out     the folder of the files
// --base    where the site is on its host: /<repository> for GitHub Pages of a repository; empty for its own domain
// --url     the origin of where the files will be (https://me.github.io): the server's address in the pages (og:url,
//           site.url) becomes it with the base; without it, the base alone
// --from    the pages to start from (default /, in each language); the pages they link to come along (--follow=0: not)
// --langs   only these languages (default all of the site)
// --force   also into a folder whose index.html isn't from an export (it would be overwritten)
//
// Only what an export wrote is replaced or deleted (the list is in <out>/.cms-export.json): other files of the folder
// stay (pictures of a README, say).
//
// lupine-cms release: a package (Site › Packages › Export) released on a live site, as Packages › Release does.
//
//   lupine-cms release shop-1.2.0.cms.json --to=https://shop.example.com [--env=.env] [--check]
//
// --to      the live site
// --check   only compared: what would be added, replaced, kept, removed
//
// The key of the site (release, app-pack build and release), as lupine-build --deploy has it: a token of the Access
// tokens page of the site's admin, or <DEV_ADMIN_USER>:<password>. From --token-file=<file> (its first line), or
// RELEASE_TOKEN of the --env file (RELEASE_TOKEN:<app> before it; a .env that git ignores) or of the environment. Never
// on the command line. It goes only over https:// (or to this computer); --insecure: http:// to another one.
//
// lupine-cms app-pack build: the pages of a site packed into an app (render/pack.ts: the app shows them without asking
// for them, only their data comes from the server). The pages everybody may see and what they show, as published on
// the site; the pages for some (access) go on coming from the server.
//
//   lupine-cms app-pack build --app=apps/shop/app [--site=http://shop.app.localhost:11080] [--env=.env] [--out=…]
//                             [--version=4]
//   lupine-cms app-pack release --app=apps/shop/app [--to=https://shop.example.com] [--env=.env] [--must]
//                               [--preview] [--note="…"]
//   lupine-cms app-pack list --app=apps/shop/app [--to=https://shop.example.com] [--env=.env]
//   lupine-cms app-pack rollback --app=apps/shop/app --to-version=3 [--to=…] [--env=.env] [--withdraw=4,5] [--must]
//                                [--key-change]
//   lupine-cms app-pack pull --app=apps/shop/app [--from=https://shop.example.com]
//   lupine-cms app-pack info <file>
//
// release: the file on the site (with the key of the site): apps that have an older one download it and
// use it (render/pack-update.ts); --must: at once, without asking (the oldest version allowed becomes this one);
// --preview: only to apps with the preview code of the site (the block Preview of the content; Settings of App packs);
// --note: what changed, for the editors (App packs of the designer).
// list: the versions on the site, the devices that use them and the downloads.
// rollback: the pages of an older version released as a new one (apps only take newer ones); --withdraw: versions
// that went wrong (apps that don't have them yet don't get them); --key-change: the site's key of the packs is not the
// one of the latest pack (apps built with that one can't read the new pack and ask their visitors to update the app).
// pull: the latest released one into the app (before a build for the stores).
//
// --app      the folder of the app: "lupineCms": { "pack": { … } } of its package.json says the rest:
//              name     the name of the pack (default: the name of the app's package)
//              site     the site of the pages (--site)
//              out      the file (default src/pages.lcp), that the app imports: import pack from './pages.lcp';
//                       setCmsPack(pack) before runApp
//              include  the pages: their paths ('/p/:id'), starts of paths ('/p/*') or ids (default: all)
//              exclude  pages left out (the same)
//              media    false: no pictures in it (the pictures the pages show: files of the media up to 1 MB, 10 MB
//                       in all; the others come from the site)
//              langs    the languages of the copies of pages (default: all of the site)
// --env      a .env with the key of the site (RELEASE_TOKEN:<name> or RELEASE_TOKEN) and that of the packs
//            (CMS_PACK_KEY:<name> or CMS_PACK_KEY); else from the environment
//
// CMS_PACK_KEY: a pack made with it can only be read with it (ChaCha20, static/pack.mjs). The site has it (it checks
// the packs released there) and the app (it reads them: "lupineNative": { "env": ["CMS_PACK_KEY"] } of its
// package.json, lupine-native --env=<the .env>). With a key, every pack is made with it, the site takes only those
// and the app reads only those. Without one (empty) packs are not encrypted, only not plain (anybody with lupine.cms
// reads them). The key is in the app: it keeps the pages from those who don't take it out of the app.
// --version  the version of the pack (default: that of the file there + 1)
import fs from 'node:fs';
import zlib from 'node:zlib';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { addressIn, cleanBase, publicAddress, siteFiles, STATIC_META } from '../src/static/site-files.mjs';
import { makePack, packHead, readPack } from '../src/static/pack.mjs';

const MANIFEST = '.cms-export.json';

const args = Object.fromEntries(
  process.argv
    .slice(3)
    .filter((a) => a.startsWith('--'))
    .map((a) => {
      const i = a.indexOf('=');
      return i < 0 ? [a.slice(2), 'true'] : [a.slice(2, i), a.slice(i + 1)];
    })
);
const command = process.argv[2];

/** a JSON request to the live site (a name under .localhost is this computer, asked by its name) */
const send = (base, pathname, payload, key) =>
  new Promise((resolve, reject) => {
    const u = new URL(pathname, base);
    const local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
    const data = JSON.stringify(payload);
    const req = (u.protocol === 'https:' ? https : http).request(
      {
        protocol: u.protocol,
        hostname: local ? '127.0.0.1' : u.hostname,
        port: u.port,
        path: u.pathname,
        method: 'POST',
        headers: { host: u.host, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), authorization: `Bearer ${key}`, 'user-agent': 'lupine-cms-release' },
        ...(local ? { servername: u.hostname } : {}),
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            resolve(JSON.parse(text));
          } catch {
            reject(new Error(`${u.origin} answered ${res.statusCode}: ${text.slice(0, 200)}`));
          }
        });
      }
    );
    req.setTimeout(120000, () => req.destroy(new Error('No answer in 2 minutes.')));
    req.on('error', reject);
    req.end(data);
  });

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

/**
 * The key of the site (see above): --token-file, RELEASE_TOKEN of --env or of the environment; only over https:// or
 * to this computer (--insecure: also http:// to another).
 */
const siteKey = (site, app) => {
  const key = args['token-file']
    ? fs.readFileSync(path.resolve(args['token-file']), 'utf8').split(/\r?\n/)[0].trim()
    : (args.env ? envKey(path.resolve(args.env), 'RELEASE_TOKEN', app) : '') || (process.env.RELEASE_TOKEN || '').trim();
  if (!key) throw new Error('No key: RELEASE_TOKEN (of --env=<.env> or of the environment) or --token-file=<file>: a token of the Access tokens page of the site, or <DEV_ADMIN_USER>:<password>.');
  const u = new URL(site);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || u.hostname.endsWith('.localhost');
  if (u.protocol !== 'https:' && !local && args.insecure !== 'true') throw new Error(`${u.origin}: the key would go unencrypted (https://, or --insecure)`);
  return key;
};

const release = async () => {
  const file = process.argv.slice(3).find((a) => !a.startsWith('--'));
  if (!file || !args.to) {
    console.log('Usage: lupine-cms release <package file> --to=https://live.example.com [--env=.env] [--check]');
    process.exit(1);
  }
  const key = siteKey(args.to, '');
  const bundle = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!bundle?.package?.name) {
    console.error(`${file} isn't the file of a package (Site › Packages › Export).`);
    process.exit(1);
  }
  const to = new URL(args.to).origin;
  const { media = [], ...rest } = bundle;
  const ask = async (b, write) => {
    const r = await send(to, '/api/cms/release', { bundle: b, write }, key);
    if (r?.status !== 'ok') throw new Error(`${to}: ${r?.message || r?.code || 'refused'}`);
    return r.result;
  };
  const show = (r, print = true) => {
    const counts = {};
    for (const i of r.items) {
      counts[i.action] = (counts[i.action] || 0) + 1;
      if (print && (i.action !== 'keep' || i.message)) console.log(`  ${i.action.padEnd(8)} ${i.kind.padEnd(10)} ${i.name}${i.message ? `: ${i.message}` : ''}`);
    }
    return Object.entries(counts).map(([a, n]) => `${n} ${a}`).join(', ');
  };
  const p = bundle.package;
  console.log(`${p.name} ${p.version} → ${to}`);
  const check = await ask({ ...rest, media: media.map((m) => ({ name: m.name, data: '' })) }, false);
  const wrong = check.items.some((i) => i.action === 'error');
  const summary = show(check, wrong || args.check === 'true');
  if (wrong) {
    console.error(`Not released (${summary}): fix the errors first.`);
    process.exit(1);
  }
  if (args.check === 'true') return console.log(`Compared: ${summary}.`);
  const missing = new Set(check.items.filter((i) => i.kind === 'media' && i.action === 'add').map((i) => i.name));
  for (const m of media.filter((x) => missing.has(x.name))) {
    const r = await send(to, '/api/cms/release/media', m, key);
    if (r?.status !== 'ok') throw new Error(`${m.name}: ${r?.message || 'not taken'}`);
  }
  const done = await ask(rest, true);
  console.log(`Released: ${show(done)}.`);
};
if (command === 'release') {
  try {
    await release();
    process.exit(0);
  } catch (e) {
    console.error(e?.message || e);
    process.exit(1);
  }
}

const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

/** a GET of the site: the bytes and the status (a name under .localhost is this computer) */
const fetchBytes = (url) =>
  new Promise((resolve, reject) => {
    const u = new URL(url);
    const local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
    const req = (u.protocol === 'https:' ? https : http).request(
      { protocol: u.protocol, hostname: local ? '127.0.0.1' : u.hostname, port: u.port, path: u.pathname + u.search, method: 'GET', headers: { host: u.host, 'user-agent': 'lupine-cms-app-pack' }, ...(local ? { servername: u.hostname } : {}) },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks) }));
      }
    );
    req.setTimeout(120000, () => req.destroy(new Error('No answer in 2 minutes.')));
    req.on('error', reject);
    req.end();
  });

/** the app of --app: its folder, the name of its pack, its settings, the file */
const packApp = () => {
  const dir = path.resolve(args.app || '.');
  const pkgFile = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgFile)) throw new Error(`${pkgFile}: no such file (--app=<folder of the app>)`);
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const o = pkg.lupineCms?.pack || {};
  const name = String(o.name || pkg.name || '').replace(/[^A-Za-z0-9._-]/g, '-');
  const out = path.resolve(dir, args.out || o.out || 'src/pages.lcp');
  return { dir, o, name, out };
};
/** the key of the packs of the app (CMS_PACK_KEY:<app> or CMS_PACK_KEY of --env, or of the environment): '' none */
const packKey = (app) => (args.env ? envKey(path.resolve(args.env), 'CMS_PACK_KEY', app) : '') || (process.env.CMS_PACK_KEY || '').trim();
/** the key to read a file with: an old pack made without a key is read without one (info, the version a build goes on from) */
const keyFor = (bytes, key) => (packHead(new Uint8Array(bytes))?.keyed ? key : '');
const versionOf = (bytes, key) => {
  try {
    const p = readPack(new Uint8Array(bytes), (b) => zlib.inflateRawSync(b), key);
    return { name: p.name, version: Number(JSON.parse(p.text('boot') || '{}').version) || 0 };
  } catch {
    return { name: '', version: 0 };
  }
};

const flag = (name) => !!args[name] && args[name] !== 'false';
const appPack = async () => {
  const sub = process.argv[3];
  if (sub === 'release') {
    const { o, name, out } = packApp();
    const site = args.to || o.site;
    if (!site) throw new Error('Where to: --to=https://… or "lupineCms": { "pack": { "site" } } of the package.json of the app.');
    const key = siteKey(site, name);
    const file = args.file ? path.resolve(args.file) : out;
    if (!fs.existsSync(file)) throw new Error(`${file}: no pack (lupine-cms app-pack build first)`);
    const bytes = fs.readFileSync(file);
    const to = new URL(site).origin;
    const must = flag('must');
    const preview = flag('preview');
    const note = typeof args.note === 'string' && args.note !== 'true' ? args.note : undefined;
    const r = await send(to, '/api/cms/release/app-pack/put', { app: name, data: bytes.toString('base64'), must, preview, note }, key);
    if (r?.status !== 'ok') throw new Error(`${to}: ${r?.message || r?.code || 'refused'}`);
    const what = preview ? 'apps with the preview code take it at their next check' : must ? 'apps with an older pack load it at once' : 'the apps take it at their next check';
    console.log(`${name} ${r.version.version}${preview ? ' (a preview)' : ''} released on ${to} (${kb(r.version.size)}): ${what}.`);
    if (r.version.keyChanged) console.log("Made with another key (CMS_PACK_KEY) than the pack before: apps built with that one can't read it and ask their visitors to update the app.");
    return;
  }
  if (sub === 'list') {
    const { o, name } = packApp();
    const site = args.to || o.site;
    if (!site) throw new Error('Where: --to=https://… or "lupineCms": { "pack": { "site" } } of the package.json of the app.');
    const to = new URL(site).origin;
    const r = await send(to, '/api/cms/release/app-pack/list', { app: name }, siteKey(site, name));
    if (r?.status !== 'ok') throw new Error(`${to}: ${r?.message || r?.code || 'refused'}`);
    const a = r.result;
    if (!a.versions.length) return console.log(`${name}: nothing released on ${to}.`);
    const flags = (v) =>
      [v.version === a.latest && 'latest', v.preview && 'preview', v.withdrawn && 'withdrawn', v.deleted && 'deleted', v.pruned && 'not kept', v.version < a.min && 'too old']
        .filter(Boolean).join(', ');
    const how = (v) => (v.how === 'rollback' ? `rollback to ${v.from}` : v.how || '');
    console.log(`${name} on ${to}: latest ${a.latest || '-'}${a.preview ? `, preview ${a.preview}` : ''}, oldest allowed ${a.min || 'any'}, ${a.keyId ? `key ${a.keyId}` : 'not encrypted'}`);
    console.log(`  ${'version'.padEnd(8)}${'made'.padEnd(18)}${'size'.padEnd(10)}${'devices'.padEnd(9)}${'downloads'.padEnd(11)}how`);
    for (const v of a.versions) {
      const d = new Date(v.made || v.at);
      const made = isNaN(+d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.toTimeString().slice(0, 5)}`;
      const devices = `${v.devices}${v.cannot ? ` (${v.cannot}!)` : ''}`;
      const rest = [how(v), flags(v), v.note && `"${v.note}"`].filter(Boolean).join('; ');
      console.log(`  ${String(v.version).padEnd(8)}${made.padEnd(18)}${kb(v.size).padEnd(10)}${devices.padEnd(9)}${String(v.downloads).padEnd(11)}${rest}`);
    }
    if (a.versions.some((v) => v.cannot)) console.log('  (n!): devices that could not read it (built with another key): they ask their visitors to update the app');
    return;
  }
  if (sub === 'rollback') {
    const { o, name } = packApp();
    const site = args.to || o.site;
    if (!site) throw new Error('Where: --to=https://… or "lupineCms": { "pack": { "site" } } of the package.json of the app.');
    const from = Number(args['to-version']);
    if (!Number.isInteger(from) || from < 1) throw new Error('Which version: --to-version=<n> (lupine-cms app-pack list shows them).');
    const withdraw = String(args.withdraw && args.withdraw !== 'true' ? args.withdraw : '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const to = new URL(site).origin;
    const r = await send(to, '/api/cms/release/app-pack/rollback', { app: name, to: from, withdraw, must: flag('must'), keyChange: flag('key-change') }, siteKey(site, name));
    if (r?.status !== 'ok') {
      if (r?.code === 'key_changed') throw new Error(`${to}: ${r.message}\n--key-change: release it all the same.`);
      throw new Error(`${to}: ${r?.message || r?.code || 'refused'}`);
    }
    const w = withdraw.length ? `; withdrawn ${withdraw.join(', ')}` : '';
    console.log(`${name} ${r.result.version} released on ${to} with the pages of ${from}${w}: ${flag('must') ? 'apps with an older pack load it at once' : 'the apps take it at their next check'}.`);
    return;
  }
  if (sub === 'pull') {
    const { o, name, out } = packApp();
    const site = args.from || o.site;
    if (!site) throw new Error('From where: --from=https://… or "lupineCms": { "pack": { "site" } } of the package.json of the app.');
    const base = new URL(site).origin;
    const key = packKey(name);
    const have = fs.existsSync(out) ? versionOf(fs.readFileSync(out), key).version : 0;
    const u = await fetchBytes(`${base}/api/cms/app/update?app=${encodeURIComponent(name)}&have=${have}`);
    const a = JSON.parse(u.body.toString('utf8') || 'null');
    if (a?.status !== 'ok') throw new Error(`${base}: ${a?.message || a?.code || `HTTP ${u.status}`}`);
    if (!a.latest) return console.log(`${name}: nothing released on ${base}; ${have ? `the app keeps ${have}` : 'no pack'}.`);
    if (a.latest.version <= have) return console.log(`${name} ${have}: the latest (${base} has ${a.latest.version}).`);
    const f = await fetchBytes(base + a.latest.url);
    if (f.status !== 200) throw new Error(`${base}${a.latest.url}: HTTP ${f.status}`);
    const sha = (await import('node:crypto')).createHash('sha256').update(f.body).digest('hex');
    if (sha !== a.latest.sha256 || packHead(new Uint8Array(f.body))?.name !== name) throw new Error(`${base}${a.latest.url}: not the file it should be (SHA-256)`);
    const check = readPack(new Uint8Array(f.body), (b) => zlib.inflateRawSync(b), key);
    for (const n of check.names()) check.read(n);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, f.body);
    console.log(`${name} ${have || '-'} → ${a.latest.version} (${kb(f.body.length)}) → ${path.relative(process.cwd(), out)}`);
    return;
  }
  if (sub === 'info') {
    const file = process.argv.slice(4).find((a) => !a.startsWith('--'));
    if (!file) throw new Error('Usage: lupine-cms app-pack info <file>');
    const bytes = new Uint8Array(fs.readFileSync(file));
    const pack = readPack(bytes, (b) => zlib.inflateRawSync(b), keyFor(bytes, packKey(packHead(bytes)?.name || '')));
    const boot = JSON.parse(pack.text('boot') || 'null');
    if (!boot) throw new Error(`${file}: a pack without its boot entry`);
    for (const name of pack.names()) pack.read(name);
    const kinds = {};
    for (const k of Object.values(boot.docs || {})) kinds[k] = (kinds[k] || 0) + 1;
    console.log(`${pack.name} ${boot.version} (format ${boot.format}${pack.keyed ? ', with a key' : ''}), made ${boot.made}, ${kb(bytes.length)}, ${pack.names().length} entries checked`);
    const media = Object.values(boot.media || {});
    const pictures = media.length ? `; ${media.length} picture${media.length > 1 ? 's' : ''} (${kb(media.reduce((n, x) => n + x, 0))})` : '';
    console.log(`  ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ') || 'no pages'}${pictures}; languages ${(boot.site?.langs || []).join(', ')}`);
    return;
  }
  if (sub !== 'build') throw new Error('Usage: lupine-cms app-pack build | release | list | rollback | pull --app=<folder of the app>, or lupine-cms app-pack info <file>');
  const { o, name, out } = packApp();
  const site = args.site || o.site;
  if (!site) throw new Error('No site: --site=http://… or "lupineCms": { "pack": { "site" } } of the package.json of the app.');
  const key = siteKey(site, name);
  const pk = packKey(name);
  let version = Number(args.version) || 0;
  if (!version && fs.existsSync(out)) {
    try {
      const was = fs.readFileSync(out);
      const old = readPack(new Uint8Array(was), (b) => zlib.inflateRawSync(b), keyFor(was, pk));
      version = (Number(JSON.parse(old.text('boot') || '{}').version) || 0) + 1;
    } catch {
      version = 0;
    }
  }
  const to = new URL(site).origin;
  // above what the site has released too
  if (!args.version) {
    const u = await fetchBytes(`${to}/api/cms/app/update?app=${encodeURIComponent(name)}`).catch(() => null);
    const latest = Number(JSON.parse(u?.body?.toString('utf8') || 'null')?.latest?.version) || 0;
    if (latest >= version) version = latest + 1;
  }
  version ||= 1;
  const r = await send(to, '/api/cms/release/app-pack', { app: name, version, include: o.include, exclude: o.exclude, langs: o.langs, media: o.media }, key);
  if (r?.status !== 'ok') throw new Error(`${to}: ${r?.message || r?.code || 'refused'}`);
  // the pictures the pages show, from the site (they are public)
  const media = [];
  for (const m of r.media || []) {
    const f = await fetchBytes(`${to}/api/cms/media/${m.name.split('/').map(encodeURIComponent).join('/')}`);
    if (f.status !== 200 || f.body.length !== m.size) throw new Error(`${to}/api/cms/media/${m.name}: HTTP ${f.status}`);
    media.push([`m/${m.name}`, new Uint8Array(f.body)]);
  }
  const bytes = makePack(name, [...r.entries, ...media], (b) => zlib.deflateRawSync(b, { level: 9 }), { key: pk });
  // read back, every entry: what the app will read
  const check = readPack(bytes, (b) => zlib.inflateRawSync(b), pk);
  for (const n of check.names()) check.read(n);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, bytes);
  const kinds = {};
  for (const k of Object.values(r.boot.docs)) kinds[k] = (kinds[k] || 0) + 1;
  const pictures = media.length ? `, ${media.length} picture${media.length > 1 ? 's' : ''} (${kb(media.reduce((n, [, b]) => n + b.length, 0))})` : '';
  console.log(`${name} ${version}: ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')}${pictures}; ${kb(bytes.length)} → ${path.relative(process.cwd(), out)}`);
  if (!pk) console.log('Not encrypted (no CMS_PACK_KEY): whoever has lupine.cms can read it. CMS_PACK_KEY in the .env of the site and the app encrypts it.');
  const why = {
    access: 'only for some (from the server)', excluded: 'exclude', not_included: 'not in include',
    too_big: 'over 1 MB (from the site)', too_much: 'over 10 MB in all (from the site)', missing: 'not in the media of the site',
  };
  const left = [...r.left.map((l) => [l.path || l.id, l.why]), ...(r.mediaLeft || []).map((l) => [`/api/cms/media/${l.name}`, l.why])];
  if (left.length) console.log(`Not in it:\n  ${left.map(([what, w]) => `${what.padEnd(24)} ${why[w] || w}`).join('\n  ')}`);
};
if (command === 'app-pack') {
  try {
    await appPack();
    process.exit(0);
  } catch (e) {
    console.error(e?.message || e);
    process.exit(1);
  }
}

const usage = () => {
  console.log(
    'Usage: lupine-cms export [--site=http://127.0.0.1:11080] --out=docs [--base=/my-repository] [--url=https://me.github.io] [--from=/,/docs] [--langs=en,zh] [--follow=0] [--force]\n' +
      '       lupine-cms release <package file> --to=https://live.example.com [--env=.env] [--check]\n' +
      '       lupine-cms app-pack build --app=<folder of the app> [--site=http://…] [--env=.env] [--out=…] [--version=n]\n' +
      '       lupine-cms app-pack release --app=<folder of the app> [--to=https://…] [--env=.env] [--must] [--preview] [--note="…"]\n' +
      '       lupine-cms app-pack list --app=<folder of the app> [--to=https://…] [--env=.env]\n' +
      '       lupine-cms app-pack rollback --app=<folder of the app> --to-version=<n> [--to=https://…] [--env=.env] [--withdraw=4,5] [--must] [--key-change]\n' +
      '       lupine-cms app-pack pull --app=<folder of the app> [--from=https://…]\n' +
      '       lupine-cms app-pack info <file>'
  );
  process.exit(1);
};
if (command !== 'export' || !args.out) usage();

// the server of this project when there is no --site: HTTP_PORT of the env file
if (!args.site) {
  const envFile = path.resolve(args.env || '.env');
  const port = fs.existsSync(envFile) ? envKey(envFile, 'HTTP_PORT', '') : '';
  if (!port) {
    console.error(`--site=http://… (or HTTP_PORT in ${envFile})`);
    process.exit(1);
  }
  args.site = `http://127.0.0.1:${port}`;
}
const site = new URL(args.site);
const lib = site.protocol === 'https:' ? https : http;
// a name under .localhost is this computer (as browsers do), the server tells its apps apart by the name
const local = site.hostname === 'localhost' || site.hostname.endsWith('.localhost');

/** the answer of the server: { status, body }, after up to 5 redirects */
const get = (url, hops = 0) =>
  new Promise((resolve) => {
    const u = new URL(url, site);
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: local ? '127.0.0.1' : u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method: 'GET',
        headers: { host: u.host, 'user-agent': 'lupine-cms-export' },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const status = res.statusCode || 0;
          if (status >= 300 && status < 400 && res.headers.location && hops < 5) {
            const next = new URL(res.headers.location, u);
            // another host: not of this site
            return resolve(
              next.host === site.host ? get(next.pathname + next.search, hops + 1) : { status, body: new Uint8Array(0) }
            );
          }
          resolve({ status, body: new Uint8Array(Buffer.concat(chunks)) });
        });
      }
    );
    req.on('error', () => resolve(null));
    req.setTimeout(60000, () => req.destroy());
    req.end();
  });

const out = path.resolve(args.out);
const base = cleanBase(args.base || '');

// a folder that has a site that isn't an export (the docs of another project): not overwritten without --force
const manifestFile = path.join(out, MANIFEST);
const before = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')).files || [] : null;
const index = path.join(out, 'index.html');
if (!before && fs.existsSync(index) && !fs.readFileSync(index, 'utf8').includes(STATIC_META) && args.force !== 'true') {
  console.error(`${index} isn't from lupine-cms export: it would be overwritten. Another folder, or --force.`);
  process.exit(1);
}

const first = await get('/api/cms/route?path=%2F');
if (!first || first.status !== 200) {
  console.error(`No site at ${site.origin}${first ? ` (HTTP ${first.status})` : ''}: is the server running?`);
  process.exit(1);
}
const langs = JSON.parse(Buffer.from(first.body).toString('utf8')).site?.langs || ['en'];
const chosen = args.langs
  ? args.langs
      .split(',')
      .map((x) => x.trim())
      .filter((l) => langs.includes(l))
  : langs;
const from = (args.from || '/')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
const addresses = [...new Set(chosen.flatMap((l) => from.map((p) => addressIn(p, l, langs))))];

let last = 0;
const { files, problems } = await siteFiles({
  get,
  addresses,
  base,
  langs: chosen,
  follow: args.follow !== '0',
  progress: (p) => {
    if (!process.stdout.isTTY) return;
    if (Date.now() - last < 500 && p.n !== p.all) return;
    last = Date.now();
    process.stdout.write(
      `\r${p.kind === 'page' ? 'page' : 'file'} ${p.n}/${p.all} ${p.name}`.slice(0, 100).padEnd(100)
    );
  },
});
if (process.stdout.isTTY) process.stdout.write('\r'.padEnd(101) + '\r');

// the address of the server in the pages (og:url, the origin of their data): where the files will be
const publicUrl = args.url ? new URL(args.url) : null;
const publicPath = publicUrl && publicUrl.pathname !== '/' ? cleanBase(publicUrl.pathname) : base;
const changed = publicAddress(files, site.origin, publicUrl ? publicUrl.origin + publicPath : base);
if (changed && !publicUrl)
  console.log(`(the server's address in the pages, such as og:url, is now ${base || '/'}…: --url=https://… makes it whole)`);

// the files; those of the last export that aren't there any more are deleted (folders left empty too)
fs.mkdirSync(out, { recursive: true });
for (const [name, bytes] of files) {
  const file = path.join(out, name);
  if (!file.startsWith(out + path.sep)) continue;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
}
let removed = 0;
for (const name of before || []) {
  if (files.has(name)) continue;
  const file = path.join(out, name);
  if (!file.startsWith(out + path.sep) || !fs.existsSync(file)) continue;
  fs.rmSync(file);
  removed++;
  for (let dir = path.dirname(file); dir !== out && fs.readdirSync(dir).length === 0; dir = path.dirname(dir))
    fs.rmdirSync(dir);
}
fs.writeFileSync(
  manifestFile,
  JSON.stringify({ site: site.origin, base, files: [...files.keys()].sort() }, null, 1) + '\n'
);

const pages = [...files.keys()].filter((x) => x.endsWith('.html')).length;
console.log(
  `${out}: ${pages} pages, ${files.size - pages} other files${removed ? `, ${removed} old ones deleted` : ''}`
);
if (problems.length) console.log(`Left out:\n  ${problems.join('\n  ')}`);
