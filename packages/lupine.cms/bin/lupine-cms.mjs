#!/usr/bin/env node
// lupine-cms export: the pages of a running site as files in a folder (GitHub Pages: docs/ of the repository), the same
// as Site › Pages › Export as a static site does as a zip. Asked as a visitor: published pages that everybody may see.
//
//   lupine-cms export --site=http://127.0.0.1:11080 --out=docs --base=/my-repository [--from=/,/docs] [--langs=en,zh]
//                     [--follow=0] [--force]
//
// --site    the address of the running server (a host *.localhost is asked at 127.0.0.1, with its name)
// --out     the folder of the files
// --base    where the site is on its host: /<repository> for GitHub Pages of a repository; empty for its own domain
// --from    the pages to start from (default /, in each language); the pages they link to come along (--follow=0: not)
// --langs   only these languages (default all of the site)
// --force   also into a folder whose index.html isn't from an export (it would be overwritten)
//
// Only what an export wrote is replaced or deleted (the list is in <out>/.cms-export.json): other files of the folder
// stay (pictures of a README, say).
//
// lupine-cms release: a package (Site › Packages › Export) released on a live site, as Packages › Release does.
//
//   CMS_RELEASE_KEY=… lupine-cms release shop-1.2.0.cms.json --to=https://shop.example.com [--check]
//
// --to      the live site (its .env has CMS_RELEASE_KEY, the same key)
// --check   only compared: what would be added, replaced, kept, removed
// The key comes from CMS_RELEASE_KEY of the environment (or --key=…, which stays in the history of the shell).
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { addressIn, cleanBase, siteFiles, STATIC_META } from '../src/static/site-files.mjs';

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
        headers: { host: u.host, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'x-cms-release-key': key, 'user-agent': 'lupine-cms-release' },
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

const release = async () => {
  const file = process.argv.slice(3).find((a) => !a.startsWith('--'));
  const key = args.key || process.env.CMS_RELEASE_KEY || '';
  if (!file || !args.to) {
    console.log('Usage: CMS_RELEASE_KEY=… lupine-cms release <package file> --to=https://live.example.com [--check]');
    process.exit(1);
  }
  if (!key) {
    console.error('No key: CMS_RELEASE_KEY (the one in the .env of the live site).');
    process.exit(1);
  }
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

const usage = () => {
  console.log(
    'Usage: lupine-cms export --site=http://127.0.0.1:11080 --out=docs [--base=/my-repository] [--from=/,/docs] [--langs=en,zh] [--follow=0] [--force]\n' +
      '       CMS_RELEASE_KEY=… lupine-cms release <package file> --to=https://live.example.com [--check]'
  );
  process.exit(1);
};
if (command !== 'export' || !args.site || !args.out) usage();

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
