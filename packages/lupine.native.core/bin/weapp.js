// lupine-native weapp: a WeChat mini program (Skyline) of the app, in dist/native/<app>/weapp.
// The bundle is the runtime of shells/weapp (globalThis.__lupine) and the app on it; the page shows the root node with
// the component ln-tree, which shows LEVELS levels of nodes with the templates written here (see runtime.ts).
// lupineNative.weapp: { appid, orientation } (orientation: portrait | landscape | auto); --appid=... instead of it.
// --open: the project in the WeChat DevTools; --preview: a QR code; --run: straight into the WeChat of the phone that
// is logged in to the DevTools (auto-preview). Tests: miniprogram-automator in the DevTools (npm i -D miniprogram-automator).
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

/** must be that of shells/weapp/src/runtime.ts */
const LEVELS = 4;

/** the command line of the WeChat DevTools (--devtools, WECHAT_DEVTOOLS_CLI) */
const cliPath = (given) => {
  const list = [given, process.env.WECHAT_DEVTOOLS_CLI, '/Applications/wechatwebdevtools.app/Contents/MacOS/cli', 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat', 'C:\\Program Files\\Tencent\\微信web开发者工具\\cli.bat'];
  return list.find((f) => f && fs.existsSync(f)) || '';
};

const common = `id="n{{n.i}}" class="ln ln-{{n.t}} {{n.k}} {{n.dis ? 'ln-dis' : ''}}" style="{{n.s}}" data-i="{{n.i}}"`;
const press = `catchtap="{{n.p ? 'tap' : ''}}" bindlongpress="{{n.lp ? 'lp' : ''}}"`;
const touch = ['start', 'move', 'end', 'cancel'].map((t) => `bindtouch${t}="{{n.tc ? 'tch' : ''}}"`).join(' ');
const field = `value="{{n.v}}" placeholder="{{n.ph}}" placeholder-style="{{n.pc}}" maxlength="{{n.ml || -1}}" disabled="{{n.dis}}" focus="{{n.fo}}" confirm-type="{{n.rk || 'done'}}" bindinput="inp" bindconfirm="sub" bindfocus="foc" bindblur="blr"`;

/** the templates of one level: its node, and its children (templates of the next level, or ln-trees) */
const level = (k) => {
  const last = k === LEVELS - 1;
  const kids = last
    ? `<block wx:if="{{n.c}}"><ln-tree wx:for="{{n.c}}" wx:key="i" i="{{item.i}}"/></block>`
    : `<block wx:if="{{n.c}}"><block wx:for="{{n.c}}" wx:key="i"><ln-tree wx:if="{{item.b}}" i="{{item.i}}"/><template wx:else is="L${k + 1}" data="{{n: item}}"/></block></block>`;
  // (a key is a property of the item: k, its place)
  // (a text without spans: no wx:for of nothing, which WeChat warns about each time)
  const spans = `<block wx:if="{{n.sp}}"><text wx:for="{{n.sp}}" wx:key="k" style="{{item.s}}" catchtap="{{item.id >= 0 && n.spp ? 'span' : ''}}" data-i="{{n.i}}" data-s="{{item.id}}">{{item.x}}</text></block>`;
  // a text that its column doesn't stretch: in a view that has its box (see wrapText in runtime.ts)
  const letters = `user-select="{{n.sel}}">{{n.x}}${spans}</text>`;
  const wrapped =
    `<view wx:if="{{n.t === 'text' && n.w}}" ${common.replace('ln-{{n.t}}', 'ln-tw')} ${press} ${touch}>` +
    `<text wx:if="{{n.nl}}" class="ln-text ln-clamp" style="{{n.ts}};-webkit-line-clamp:{{n.nl}}" max-lines="{{n.nl}}" overflow="ellipsis" ${letters}` +
    `<text wx:else class="ln-text" style="{{n.ts}}" ${letters}</view>`;
  return [
    `<template name="L${k}">`,
    wrapped,
    `<text wx:elif="{{n.t === 'text' && n.nl}}" ${common.replace('style="{{n.s}}"', `style="{{n.s}};-webkit-line-clamp:{{n.nl}}"`).replace('ln-{{n.t}}', 'ln-{{n.t}} ln-clamp')} ${press} ${touch} user-select="{{n.sel}}" max-lines="{{n.nl}}" overflow="ellipsis">{{n.x}}${spans}</text>`,
    `<text wx:elif="{{n.t === 'text'}}" ${common} ${press} ${touch} user-select="{{n.sel}}">{{n.x}}${spans}</text>`,
    `<view wx:elif="{{n.t === 'button'}}" ${common} ${press} hover-class="{{n.dis ? 'none' : 'ln-press'}}"><text class="ln-button-text">{{n.x}}</text></view>`,
    `<input wx:elif="{{n.t === 'input'}}" ${common} ${field} password="{{n.pw}}" type="{{n.kt || 'text'}}"/>`,
    `<textarea wx:elif="{{n.t === 'textarea'}}" ${common} ${field}/>`,
    `<scroll-view wx:elif="{{n.t === 'scroll'}}" ${common.replace('ln-{{n.t}}', "ln-{{n.t}} {{n.hz ? 'ln-hz' : ''}}")} ${touch} type="list" enable-flex scroll-x="{{n.hz && !n.ns}}" scroll-y="{{!n.hz && !n.ns}}" scroll-top="{{n.st}}" scroll-left="{{n.sl}}" scroll-with-animation="{{n.sa}}" show-scrollbar="{{!n.nb}}" bindscroll="{{n.sc || n.pg || n.snp ? 'scr' : ''}}"><block wx:if="{{n.c}}"><ln-tree wx:for="{{n.c}}" wx:key="i" i="{{item.i}}"/></block></scroll-view>`,
    `<switch wx:elif="{{n.t === 'switch'}}" ${common} checked="{{n.v}}" disabled="{{n.dis}}" bindchange="sw"/>`,
    `<slider wx:elif="{{n.t === 'slider'}}" ${common} min="{{n.mn || 0}}" max="{{n.mx || 100}}" step="{{n.stp || 1}}" value="{{n.v}}" disabled="{{n.dis}}" bindchanging="sl" bindchange="sl"/>`,
    `<image wx:elif="{{n.t === 'image'}}" ${common} ${press} ${touch} src="{{n.src}}" mode="{{n.md || 'aspectFill'}}" bindload="{{n.ld ? 'ld' : ''}}" binderror="{{n.er ? 'er' : ''}}"/>`,
    `<image wx:elif="{{n.t === 'icon'}}" ${common} src="{{n.ic}}" mode="aspectFit"/>`,
    `<canvas wx:elif="{{n.t === 'canvas'}}" ${common} ${press} ${touch} type="2d"/>`,
    `<canvas wx:elif="{{n.t === 'gl.view'}}" ${common} ${touch} type="webgl2"/>`,
    `<view wx:elif="{{n.t === 'spinner'}}" ${common}/>`,
    `<video wx:elif="{{n.t === 'video'}}" ${common} src="{{n.src}}" controls="{{n.co}}" muted="{{n.mu}}" loop="{{n.lo}}" autoplay="{{!n.pa}}" object-fit="{{n.md === 'aspectFit' ? 'contain' : n.md === 'scaleToFill' ? 'fill' : 'cover'}}" bindloadedmetadata="ld" binderror="er" bindended="vend" bindtimeupdate="vtime" bindwaiting="vwait" bindplay="vplay"/>`,
    `<view wx:elif="{{n.t === 'webview'}}" ${common}><text class="ln-note">WebView: not in a mini program</text></view>`,
    `<view wx:else ${common} ${press} ${touch} hover-class="{{n.p && !n.calm ? 'ln-press' : 'none'}}">${kids}</view>`,
    `</template>`,
  ].join('\n');
};

/** base styles: CSS like Yoga (Skyline has most of it already; a page that falls back to WebView needs all of it) */
const baseCss = `
.ln{box-sizing:border-box;flex-shrink:0;position:relative;display:flex;flex-direction:column;min-width:0;min-height:0;border:0 solid #000;font-size:14px}
.ln-text{display:block;white-space:pre-wrap;word-break:break-word}
/* WebView: max-lines is Skyline's */
.ln-clamp{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
.ln-button{padding:6px 14px;border:1px solid rgba(136,136,136,0.53);border-radius:6px;background-color:rgba(136,136,136,0.13);align-items:center;justify-content:center}
.ln-button-text{color:inherit;font-size:inherit}
.ln-dis{opacity:0.5}
.ln-press{opacity:0.6}
.ln-input,.ln-textarea{padding:6px 8px;border:1px solid rgba(136,136,136,0.53);border-radius:6px;min-height:36px}
.ln-textarea{min-height:72px}
.ln-bare{padding:0;border-width:0;border-radius:0;min-height:0}
.ln-image,.ln-canvas{overflow:hidden}
.ln-slider{margin:0}
.ln-none{pointer-events:none}.ln-box-none{pointer-events:none}.ln-box-none>.ln{pointer-events:auto}.ln-box-only>.ln{pointer-events:none}
.ln-spinner{width:20px;height:20px;border:2px solid #888888;border-right-color:transparent;border-radius:50%;animation:ln-spin 0.8s linear infinite;align-self:center}
.ln-spinner-large{width:36px;height:36px;border-width:3px}
@keyframes ln-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
.ln-note{color:#888888;font-size:12px}
/* WebView: a horizontal scroll view (enable-flex) has its children in a row */
.ln-hz{flex-direction:row}
`.trim();

const treeJs = `// ln-tree: LEVELS levels of nodes of lupine (lupine-native weapp writes it; the runtime is in lupine.js)
// (the runtime may come after this module: tests start the bundle later)
const mp = () => globalThis.__lupineMp;
const on = (name) => function (e) { mp().componentEvent(name, e); };
Component({
  options: { virtualHost: true },
  properties: { i: Number },
  data: { n: null },
  observers: {
    i(i) {
      if (this.on && i !== this.on) { mp().detach(this, this.on); this.on = 0; }
      if (i && this.live && !this.on) { this.on = i; mp().attach(this, i); }
    },
  },
  lifetimes: {
    attached() { this.live = true; const i = this.properties.i; if (i && !this.on) { this.on = i; mp().attach(this, i); } },
    detached() { this.live = false; if (this.on) mp().detach(this, this.on); this.on = 0; },
  },
  methods: { tap: on('tap'), lp: on('lp'), tch: on('tch'), span: on('span'), inp: on('inp'), sub: on('sub'), foc: on('foc'), blr: on('blr'), sw: on('sw'), sl: on('sl'), scr: on('scr'), ld: on('ld'), er: on('er'), vend: on('vend'), vtime: on('vtime') },
});
`;

// the bundle may come after the page (tests: when the test runner has connected, see runTest)
// back: while the app has an onBack, an invisible page-container takes the back button or gesture first (beforeleave)
const pageJs = `Page({
  data: { root: 0, guard: false },
  onLoad() {
    const show = () => {
      globalThis.__lupineMp.setPage(this);
      this.setData({ root: globalThis.__lupineMp.rootNode(), guard: globalThis.__lupineMp.wantsBack() });
    };
    if (globalThis.__lupineMp) show();
    else globalThis.__lupineReady = show;
  },
  onResize() { if (globalThis.__lupineMp) globalThis.__lupineMp.resized(); },
  back() { if (globalThis.__lupineMp) globalThis.__lupineMp.back(); },
  // the menu at the top right: what the app's share() gave (lupine's onURL hears its url)
  onShareAppMessage() { return globalThis.__lupineMp ? globalThis.__lupineMp.shareMessage(false) : {}; },
  onShareTimeline() { return globalThis.__lupineMp ? globalThis.__lupineMp.shareMessage(true) : {}; },
});
`;

/**
 * Douyin wraps each file in a function whose parameters hide globalThis (and Function, window, ...): a function that
 * isn't strict gets the real one as its this. The files that use globalThis start with this line.
 */
const realGlobal = 'globalThis = (function () { return this; })();\n';

/** Douyin: the bundle (strict) in a function after that line, so that it sees the real globalThis */
const douyinBundle = (file) => {
  const code = fs.readFileSync(file, 'utf8');
  if (!code.startsWith(realGlobal)) fs.writeFileSync(file, `${realGlobal}(function () {\n${code}\n})();\n`);
};

/**
 * app.js of a test on a phone (no automator there): the console goes to the test runner's server (report, see
 * minigame.js), which says whether the storage starts empty; then the app. A phone sends to an address of the local
 * network over http only in the debug mode (vConsole), which is switched on first.
 */
const reportingApp = (report) => `const report = ${JSON.stringify(report)};
// this build: WeChat may start the version that it has kept first (the test runner answers it "old")
const build = ${JSON.stringify(Date.now().toString(36) + Math.random().toString(36).slice(2, 8))};
let queue = [];
let sending = false;
const flush = () => {
  if (sending || !queue.length) return;
  sending = true;
  const lines = queue;
  queue = [];
  wx.request({ url: report + '/log', method: 'POST', data: JSON.stringify(lines), header: { 'content-type': 'text/plain' }, complete: () => { sending = false; flush(); } });
};
const text = (v) => (typeof v === 'string' ? v : v instanceof Error ? v.stack || String(v) : (() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })());
['log', 'info', 'warn', 'error'].forEach((level) => {
  const own = console[level].bind(console);
  console[level] = (...a) => {
    own(...a);
    const line = (level === 'error' ? '[error] ' : '') + a.map(text).join(' ');
    queue.push(line);
    setTimeout(flush, 30);
    // the end: WeChat may keep this app while it starts the next one, which then gets no WebGL
    if (/^TEST RESULT /.test(line) && globalThis.__lupineRelease) setTimeout(globalThis.__lupineRelease, 300);
  };
});
wx.onError((e) => console.error(e && (e.message || e)));
wx.onUnhandledRejection((e) => console.error('unhandled', e && (e.reason || e)));
// this start of the app; WeChat may show an app of an earlier run again (autoReLaunch) instead of starting the new one
const run = Date.now().toString(36) + Math.random().toString(36).slice(2);
const start = () => wx.request({ url: report + '/start?run=' + run + '&build=' + build, method: 'POST', complete: (r) => { const answer = r && r.data; console.log('[app] start ' + build + ' ' + answer); if (answer === 'old') return; if (answer !== 'keep') wx.clearStorageSync(); require('./lupine.js'); } });
if (wx.getAppBaseInfo().enableDebug) start();
else wx.setEnableDebug({ enableDebug: true, complete: () => setTimeout(start, 1000) });
let shown = false;
App({
  onShow() {
    if (!shown) return void (shown = true);
    wx.request({ url: report + '/shown?run=' + run, method: 'POST', complete: (r) => r && r.data === 'restart' && wx.restartMiniProgram && wx.restartMiniProgram({ path: '/pages/index/index' }) });
  },
});
`;

/** Douyin: the same project with its file types and tt: */
const kinds = { weapp: { xml: 'wxml', css: 'wxss', prefix: 'wx:' }, douyin: { xml: 'ttml', css: 'ttss', prefix: 'tt:' } };
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
};

/**
 * Everything of the project but the bundle (lupine.js, see starter).
 * test: the app starts when the test runner says so (globalThis.__lupineLoad), not before it listens
 * renderer: skyline (default) or webview (to see a page as it falls back); vconsole: the console on the phone
 * flavor: weapp or douyin; report: a test on a phone sends its console there (see reportingApp)
 * @param {{ dir: string, config: any, release?: boolean, appid?: string, test?: boolean, renderer?: string, vconsole?: boolean, flavor?: string, report?: string }} o
 */
const project = ({ dir, config, release, appid, test, renderer, vconsole, flavor = 'weapp', report = '' }) => {
  const kind = kinds[flavor];
  // Douyin has no virtualHost: an ln-tree is a box (and one more inside it) between a node and its parent, which
  // breaks flex (flex: 1, rows): they leave the layout (display: contents; ln-host and app.ttss)
  const douyin = flavor === 'douyin';
  const xml = (text) => (douyin ? text.replace(/<ln-tree /g, '<ln-tree class="ln-host" ') : text).replace(/\bwx:/g, kind.prefix);
  // (and its canvas is 225px high unless it has a height)
  const host = douyin ? '.ln-host{display:contents}\n.ln-canvas{height:auto}\n' : '';
  const w = (flavor === 'douyin' ? config.douyin : config.weapp) || {};
  // code in subpackages (WeChat: require.async; see bundleSubpackages and loadSubpackage of src/api.ts)
  const subs = flavor === 'weapp' ? subpackagesOf(config) : [];
  const orientation = w.orientation || (config.orientation === 'landscape' ? 'landscape' : config.orientation === 'any' ? 'auto' : 'portrait');
  write(
    path.join(dir, 'app.json'),
    JSON.stringify(
      {
        pages: ['pages/index/index'],
        window: { navigationStyle: 'custom', pageOrientation: orientation, backgroundColor: '#ffffff' },
        ...(flavor === 'weapp' && {
          lazyCodeLoading: 'requiredComponents',
          renderer: renderer || 'skyline',
          componentFramework: 'glass-easel',
          rendererOptions: { skyline: { disableABTest: true, defaultDisplayBlock: false, sdkVersionBegin: '3.0.2', sdkVersionEnd: '15.255.255' } },
          style: 'v2',
        }),
        // the location: a reason (at most 30 characters, lupineNative.weapp.locationReason), and the api it uses
        ...((config.permissions || []).includes('location') && {
          permission: { 'scope.userLocation': { desc: (w.locationReason || `${config.title || config.name} uses your location`).slice(0, 30) } },
          ...(flavor === 'weapp' && { requiredPrivateInfos: ['getLocation', 'startLocationUpdate', 'onLocationChange'] }),
        }),
        ...(subs.length && { subpackages: subs.map(([name]) => ({ root: `${name}/`, pages: [] })) }),
        sitemapLocation: 'sitemap.json',
      },
      null,
      2
    ) + '\n'
  );
  write(path.join(dir, 'sitemap.json'), JSON.stringify({ rules: [{ action: 'allow', page: '*' }] }, null, 2) + '\n');
  // the DevTools keep their own settings of the project in project.private.config.json
  write(
    path.join(dir, 'project.config.json'),
    JSON.stringify(
      {
        appid: appid || w.appid || 'touristappid',
        projectname: config.name,
        compileType: 'miniprogram',
        // Douyin: a native mini program (not one of its frameworks)
        ...(flavor === 'douyin' && { douyinProjectType: 'native' }),
        setting: { es6: false, enhance: false, postcss: false, minified: !!release, skylineRenderEnable: true, compileWorklet: true, urlCheck: !!release, ignoreDevUnusedFiles: false },
        packOptions: { ignore: [{ type: 'file', value: '.start.js' }] },
        condition: {},
      },
      null,
      2
    ) + '\n'
  );
  // vconsole: the console of the mini program on the phone (a button at the bottom right)
  const debug = vconsole ? `${flavor === 'douyin' ? 'tt' : 'wx'}.setEnableDebug({ enableDebug: true });\n` : '';
  const pre = flavor === 'douyin' ? realGlobal : '';
  // Douyin: the test runner can't reach the app (douyinide runs its JS elsewhere): a test starts at once, from empty
  // storage the first time this build starts; a reload of the same build (TEST RESTART: simulator-refresh) keeps it
  const buildId = Date.now().toString(36);
  const douyinTest =
    flavor === 'douyin' && test
      ? `if (tt.getStorageSync('__lupine_test_build') !== '${buildId}') { tt.clearStorageSync(); tt.setStorageSync('__lupine_test_build', '${buildId}'); }\nrequire('./lupine.js');\nApp({});\n`
      : '';
  // the paths of require.async must be written out
  const modules = subs.length ? `globalThis.__lupineModules = { ${subs.map(([name]) => `${JSON.stringify(name)}: () => require.async('./${name}/index.js')`).join(', ')} };\n` : '';
  write(path.join(dir, 'app.js'), modules + (test && report ? reportingApp(report) : douyinTest ? pre + debug + douyinTest : pre + debug + (test ? `globalThis.__lupineLoad = () => require('./lupine.js');\nApp({});\n` : `require('./lupine.js');\nApp({});\n`)));
  write(path.join(dir, `app.${kind.css}`), douyin ? '#__eventProxy__{display:contents}\n' : '');
  write(path.join(dir, 'pages/index/index.js'), pre + pageJs);
  write(path.join(dir, 'pages/index/index.json'), JSON.stringify({ usingComponents: { 'ln-tree': '../../components/ln-tree/index' }, disableScroll: true, navigationStyle: 'custom' }, null, 2) + '\n');
  const guard = flavor === 'weapp' ? `<page-container show="{{guard}}" overlay="{{false}}" duration="{{0}}" custom-style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none" bind:beforeleave="back"></page-container>\n` : '';
  write(path.join(dir, `pages/index/index.${kind.xml}`), xml(`<view class="page"><ln-tree wx:if="{{root}}" i="{{root}}"/></view>\n${guard}`));
  write(path.join(dir, `pages/index/index.${kind.css}`), '.page{width:100%;height:100vh;display:flex;flex-direction:column;overflow:hidden}\n' + host);
  const templates = [];
  for (let k = 0; k < LEVELS; k++) templates.push(level(k));
  write(path.join(dir, `components/ln-tree/index.${kind.xml}`), xml(`${templates.join('\n')}\n<template wx:if="{{n}}" is="L0" data="{{n: n}}"/>\n`));
  write(path.join(dir, 'components/ln-tree/index.json'), JSON.stringify({ component: true, usingComponents: { 'ln-tree': './index' } }, null, 2) + '\n');
  write(path.join(dir, 'components/ln-tree/index.js'), pre + treeJs);
  write(path.join(dir, `components/ln-tree/index.${kind.css}`), baseCss + '\n' + host);
};

/** lupineNative.weapp.subpackages: [name, entry file] (a name is a folder of the project) */
const subpackagesOf = (config) => {
  const list = Object.entries((config.weapp && config.weapp.subpackages) || {});
  for (const [name] of list) if (!/^[a-z][a-z0-9_-]{0,31}$/.test(name) || ['assets', 'pages', 'components'].includes(name)) throw new Error(`lupineNative.weapp.subpackages: "${name}" can't be the name of a subpackage`);
  return list;
};
/** the folders of the subpackages in app.json */
const subpackageRoots = (dir) => {
  try {
    return (JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).subpackages || []).map((p) => p.root.replace(/\/+$/, ''));
  } catch (e) {
    return [];
  }
};
/** what the main package has: the project without its subpackages */
const mainSize = (dir) => subpackageRoots(dir).reduce((total, root) => total - (fs.existsSync(path.join(dir, root)) ? sizeOf(path.join(dir, root)) : 0), sizeOf(dir));

/** the entry of the bundle: the runtime first, then the app */
const starter = (dir, entry, core) => {
  const file = path.join(dir, '.start.js');
  write(file, `import ${JSON.stringify(path.join(core, 'shells/weapp/src/runtime.ts'))};\nimport ${JSON.stringify(entry)};\n`);
  return file;
};

/** the main package may have 2 MB */
/** what the package of a mini program has: the files that the DevTools upload */
const sizeOf = (dir) => {
  let total = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'project.private.config.json') continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else total += fs.statSync(f).size;
    }
  };
  walk(dir);
  return total;
};

const MAIN_PACKAGE = 2 * 1048576;
/** the name of a file of assets/ as the app knows it: without the .bin that assets() added */
const unbin = (name) => {
  const plain = name.replace(/\.(bin|wasm)$/, '');
  return plain !== name && /\.[^.]+$/.test(plain) && !readable.test(plain) ? plain : name;
};
/**
 * Assets on a server (base: its address for this app, such as https://example.com/api/mini/v1/assets/my-app; the
 * server of lupine-games' game-home has it). When the package has more than a main package may have, the largest
 * files of assets/ (not those in folders) go to <dir>-remote, which uploadAssets sends; app.js gets their list
 * (globalThis.__lupineRemote, see shells/weapp/src/wx.ts), and the app downloads one when it uses it.
 * @returns {{ [name: string]: number }} the files on the server and their sizes
 */
const remoteAssets = (dir, base) => {
  const out = `${dir}-remote`;
  fs.rmSync(out, { recursive: true, force: true });
  const app = path.join(dir, 'app.js');
  const code = fs.readFileSync(app, 'utf8').replace(/^globalThis\.__lupineRemote = .*\n/m, '');
  const files = {};
  const folder = path.join(dir, 'assets');
  if (base && fs.existsSync(folder)) {
    // room for app.js's list, and some to spare
    let total = mainSize(dir);
    const list = fs
      .readdirSync(folder, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => ({ file: path.join(folder, e.name), name: unbin(e.name), size: fs.statSync(path.join(folder, e.name)).size }))
      .sort((a, b) => b.size - a.size);
    for (const f of list) {
      if (total <= MAIN_PACKAGE - 64 * 1024) break;
      if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(f.name)) continue;
      fs.mkdirSync(out, { recursive: true });
      fs.renameSync(f.file, path.join(out, f.name));
      files[f.name] = f.size;
      total -= f.size;
    }
  }
  const line = Object.keys(files).length ? `globalThis.__lupineRemote = ${JSON.stringify({ base: base.replace(/\/+$/, ''), files })};\n` : '';
  // after Douyin's line that finds globalThis
  const at = code.startsWith(realGlobal) ? realGlobal.length : 0;
  fs.writeFileSync(app, code.slice(0, at) + line + code.slice(at));
  if (line) console.log(`[lupine-native] on the server (${base}): ${Object.keys(files).length} files of assets/, ${(Object.values(files).reduce((a, b) => a + b, 0) / 1048576).toFixed(2)} MB (${path.basename(out)}; --upload-assets sends them)`);
  return files;
};

/**
 * Sends the files of remoteAssets (<dir>-remote) that the server hasn't got (or has another version of): in parts of
 * 500 KB, each with the key (token: a token of the server's Access tokens page, or <DEV_ADMIN_USER>:<password>).
 */
const uploadAssets = async (dir, base, token) => {
  const out = `${dir}-remote`;
  const crypto = require('crypto');
  const url = base.replace(/\/+$/, '');
  if (!token) throw new Error('--upload-assets: the key of the server, --token-file=<file> (its first line) or LUPINE_ASSETS_TOKEN');
  // the key goes with every request: over a checked connection, and never on to where the server sends us
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/.test(url)) throw new Error(`--upload-assets: the key would go unencrypted to ${url} (https://)`);
  const post = async (pathName, body) => {
    const r = await fetch(`${url}/${pathName}`, { method: 'POST', body, redirect: 'manual' });
    if (r.status >= 300 && r.status < 400) throw new Error(`${url} sends on to another address (${r.status}): nothing was sent there, use the last address`);
    const json = await r.json().catch(() => ({ status: 'error', message: `HTTP ${r.status}` }));
    if (json.status !== 'ok') throw new Error(`${url}/${pathName}: ${json.message || r.status}`);
    return json;
  };
  const there = new Map((await post('list', JSON.stringify({ accessToken: token }))).files.map((f) => [f.name, f.sha256]));
  const names = fs.existsSync(out) ? fs.readdirSync(out).filter((n) => !n.startsWith('.')) : [];
  let sent = 0;
  for (const name of names) {
    const data = fs.readFileSync(path.join(out, name));
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    if (there.get(name) === sha256) continue;
    const size = 500 * 1024;
    const total = Math.max(1, Math.ceil(data.length / size));
    for (let index = 0; index < total; index++) {
      const head = JSON.stringify({ accessToken: token, name, index, total, size: data.length, sha256 });
      await post('upload', Buffer.concat([Buffer.from(head + '\n\n'), data.subarray(index * size, (index + 1) * size)]));
    }
    sent++;
    console.log(`[lupine-native] uploaded ${name} (${(data.length / 1024).toFixed(0)} KB)`);
  }
  console.log(`[lupine-native] assets on the server: ${names.length} files, ${sent} sent, ${names.length - sent} were there`);
};

const checkSize = (dir) => {
  const total = mainSize(dir);
  const mb = total / 1048576;
  const subs = subpackageRoots(dir).map((root) => `${root} ${(sizeOf(path.join(dir, root)) / 1048576).toFixed(2)} MB`);
  console.log(`[lupine-native] mini program package: ${mb.toFixed(2)} MB${subs.length ? ` (subpackages: ${subs.join(', ')})` : ''}${mb > 2 ? ' — more than the 2 MB of a main package: it can be previewed, not uploaded' : ''}`);
  return total;
};

const devtools = (cli, list, { inherit = true } = {}) => {
  if (!cli) throw new Error('the WeChat DevTools are not installed (https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html), or --devtools=<its cli>');
  const r = spawnSync(cli, list, { stdio: inherit ? 'inherit' : 'pipe', encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`devtools ${list[0]}: ${(r.stderr || r.stdout || '').trim().slice(-400) || `exit ${r.status}`} — is the service port on? (Settings → Security → Service port)`);
  return r.stdout;
};
const open = (cli, dir) => devtools(cli, ['open', '--project', dir]);
const preview = (cli, dir, out) => devtools(cli, ['preview', '--project', dir, '--qr-format', 'terminal', ...(out ? ['--qr-output', out] : [])]);
const autoPreview = (cli, dir) => devtools(cli, ['auto-preview', '--project', dir]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * The tests of the app in the simulator of the DevTools: TEST lines from the console, SHOT name: a picture.
 * @returns {Promise<{ lines: string[], failed: boolean }>}
 */
/** a port for the automation of a project: one each (the DevTools keep the port of a project open after its tests) */
const portOf = (dir) => 9440 + ([...path.resolve(dir)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 60);

const runTest = async ({ cli, dir, out, seconds = 300, port = portOf(dir) }) => {
  let automator;
  try {
    automator = require(require.resolve('miniprogram-automator', { paths: [process.cwd(), __dirname] }));
  } catch {
    throw new Error('tests of weapp need miniprogram-automator: npm i -D miniprogram-automator');
  }
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  // the automator leaves some of its own calls without a catch (a timeout while the DevTools compile): not the end of the tests
  const loose = (e) => console.log(`[lupine-native] automator: ${e && e.message}`);
  process.on('unhandledRejection', loose);
  const lines = [];
  const shots = [];
  let mp;
  /** the project in the DevTools, with automation; the console of the mini program comes here */
  const open = async () => {
    devtools(cli, ['auto', '--project', dir, '--auto-port', String(port)], { inherit: false });
    for (let attempt = 0; ; attempt++) {
      try {
        mp = await automator.connect({ wsEndpoint: `ws://127.0.0.1:${port}` });
        break;
      } catch (e) {
        if (attempt === 20) throw e;
        await sleep(3000);
      }
    }
    mp.on('console', said);
    mp.on('exception', failed);
  };
  const said = (m) => {
    const text = (m.args || []).map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    const all = text.split('\n');
    // an error: with its first places
    const keep = /^[^\n]*(rror|warn)/i.test(text) && !/^(TEST|SHOT) /.test(text) ? all.slice(0, 6) : all.filter((l) => /TEST |SHOT |rror|warn/i.test(l));
    for (const l of keep) {
      lines.push(l);
      console.log(l);
      if (/^SHOT /.test(l)) shots.push(l.slice(5).trim());
    }
  };
  const failed = (e) => {
    const l = `error: ${e.message} ${(e.stack || '').split('\n').slice(0, 3).join(' ')}`;
    lines.push(l);
    console.log(l);
  };
  await open();
  // the DevTools may still be compiling
  const launch = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await mp.reLaunch('/pages/index/index');
      } catch (e) {
        if (attempt === 15) throw e;
        await sleep(3000);
      }
    }
  };
  const shoot = (name) => {
    // a screenshot of the DevTools can hang
    const late = new Promise((_, no) => setTimeout(() => no(new Error('no picture after 20 s')), 20000));
    return Promise.race([mp.screenshot({ path: path.join(out, `shot-${name}.png`) }), late]).catch((e) => lines.push(`warn: screenshot ${name}: ${e.message}`));
  };
  const alive = () => Promise.race([mp.evaluate(() => typeof globalThis.__lupine !== 'undefined').catch(() => true), sleep(5000).then(() => true)]);
  const until = Date.now() + seconds * 1000;
  // TEST RESTART: the mini program is started once more, with what it has stored
  let restarts = 0;
  const asked = () => lines.filter((l) => /TEST RESTART/.test(l)).length;
  const over = () => lines.some((l) => /TEST RESULT/.test(l)) || asked() > restarts;
  let keep = false;
  // the DevTools can see the new files late (after the first screenshot) and start the app again: then the tests start again too
  for (let start = 0; start < 5; start++) {
    await launch();
    // the storage of the test starts empty; then the app (and its tests) start
    if (!keep) await mp.callWxMethod('clearStorageSync').catch(() => {});
    for (let attempt = 0; ; attempt++) {
      try {
        await mp.evaluate(() => globalThis.__lupineLoad && (globalThis.__lupineLoad(), 1));
        break;
      } catch (e) {
        if (attempt === 5) throw e;
        await sleep(3000);
        await launch();
      }
    }
    let taken = 0;
    let checked = Date.now();
    let again = false;
    while (!over() && Date.now() < until) {
      while (taken < shots.length) await shoot(shots[taken++]);
      if (Date.now() - checked > 2000) {
        checked = Date.now();
        if (!(await alive())) {
          again = true;
          break;
        }
      }
      await sleep(100);
    }
    if (!again) {
      while (taken < shots.length) await shoot(shots[taken++]);
      if (lines.some((l) => /TEST RESULT/.test(l)) || asked() <= restarts || restarts > 0) break;
      restarts++;
      keep = true;
      // a new start: the project is closed and opened again (the DevTools write the storage to the disk a little later)
      console.log('[lupine-native] the mini program starts again');
      await sleep(8000);
      await mp.close().catch(() => {});
      mp.disconnect();
      await sleep(6000);
      await open();
      shots.splice(0, taken);
      continue;
    }
    console.log('[lupine-native] the DevTools started the mini program again: the tests start again');
    lines.length = 0;
    shots.length = 0;
    restarts = 0;
    keep = false;
  }
  mp.disconnect();
  process.off('unhandledRejection', loose);
  if (!over()) lines.push(`TEST RESULT FAILED no result after ${seconds} s`);
  fs.writeFileSync(path.join(out, 'log.txt'), lines.join('\n') + '\n');
  const last = lines.filter((l) => /TEST RESULT/.test(l)).pop() || '';
  return { lines, failed: !/RESULT PASSED/.test(last) || lines.some((l) => /TEST FAIL /.test(l)) };
};

/** the files of the package that a mini program reads (FileSystemManager): the others (fonts, data) get .bin; wx.ts does the same */
const readable = /\.(png|jpe?g|gif|webp|svg|mp3|m4a|aac|wav|ogg|mp4|wasm|br|bin)$/i;
/** Douyin leaves out of its package the files it doesn't know (.bin, .json, .txt ...); it keeps .wasm as it is */
const douyinKeeps = /\.(png|jpe?g|gif|webp|svg|mp3|m4a|aac|wav|ogg|mp4|wasm|ttf|otf|woff)$/i;
/** fonts: a mini game gives them to wx.loadFont by their name (game: true) */
const fonts = /\.(ttf|otf)$/i;
const assets = (dir, game = false, flavor = 'weapp') => {
  const walk = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const file = path.join(d, e.name);
      if (e.isDirectory()) walk(file);
      // (each build writes the file again)
      else if (flavor === 'douyin') {
        if (!douyinKeeps.test(e.name)) fs.renameSync(file, `${file}.wasm`);
      } else if (!readable.test(e.name) && !(game && fonts.test(e.name))) fs.renameSync(file, `${file}.bin`);
    }
  };
  walk(path.join(dir, 'assets'));
};

/** global names that a mini program hides (or lacks) in its files; the bundle reads them from globalThis */
const hidden = ['requestAnimationFrame', 'cancelAnimationFrame', 'fetch', 'URL', 'URLSearchParams', 'Headers', 'FormData', 'AbortController', 'TextEncoder', 'TextDecoder', 'atob', 'btoa', 'self', 'window', 'document', 'navigator', 'location', 'localStorage', 'performance', 'WebSocket', 'XMLHttpRequest'];

module.exports = { portOf, hidden, douyinBundle, subpackagesOf, remoteAssets, uploadAssets, readable, assets, LEVELS, cliPath, project, starter, checkSize, open, preview, autoPreview, runTest, level, baseCss };
