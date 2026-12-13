// The native runtime of a WeChat mini game, in JavaScript: globalThis.__lupine (src/native-globals.d.ts) on the one
// canvas of the game. tree.ts lays the nodes out with Yoga (yoga.wasm), host.ts draws them and takes the fingers;
// the functions of the platform (files, network, storage ...) are those of the mini program (shells/weapp).
// The starter that lupine-native minigame writes calls boot() with the app.
import { call as callWx, callSync as callSyncWx, setEmitter, shareMessage } from '../../weapp/src/calls';
import { assetFile, download } from '../../weapp/src/wx';
import { makeHost } from './host';
import { families, setRuler } from './text';
import { makeTree, ROOT } from './tree';
import { loadYoga } from './yoga';

declare const wx: any;
declare const WXWebAssembly: any;

const g = globalThis as any;
const timeOrigin = Date.now();
// native.ts replaces these: the runtime keeps the platform's own
const platformTimeout: typeof setTimeout = g.setTimeout.bind(g);
const platformConsole = g.console;
const platformFrame: (fn: () => void) => any =
  typeof g.requestAnimationFrame === 'function' ? g.requestAnimationFrame.bind(g) : (fn: () => void) => platformTimeout(fn, 16);

const emit = (node: number, name: string, payload?: unknown) => g.__lupineEvent?.(node, name, payload);

const info = () => (typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync());

// Test builds (bin/minigame.js): the console goes to the server of the test runner, and "SHOT name" sends a picture
// of the canvas, since the automator of the DevTools can't reach a game.
const report = (url: string, canvas: any) => {
  let queue: string[] = [];
  let sending = false;
  const post = (path: string, data: string, done?: () => void) =>
    wx.request({ url: url + path, method: 'POST', data, header: { 'content-type': 'text/plain' }, complete: () => done && done() });
  const flush = () => {
    if (sending || !queue.length) return;
    sending = true;
    const lines = queue;
    queue = [];
    post('/log', JSON.stringify(lines), () => {
      sending = false;
      flush();
    });
  };
  const text = (v: any) => (typeof v === 'string' ? v : v instanceof Error ? v.stack || String(v) : (() => { try { return JSON.stringify(v); } catch { return String(v); } })());
  for (const level of ['log', 'info', 'warn', 'error']) {
    const own = platformConsole[level].bind(platformConsole);
    try {
      platformConsole[level] = (...a: any[]) => {
        own(...a);
        const line = (level === 'error' ? '[error] ' : '') + a.map(text).join(' ');
        queue.push(line);
        const shot = /^SHOT (.+)$/.exec(line);
        // after the frame that shows what the test has just done
        if (shot) platformTimeout(() => post(`/shot?name=${encodeURIComponent(shot[1])}`, canvas.toDataURL('image/png')), 300);
        platformTimeout(flush, 30);
      };
    } catch (e) {
      own('[lupine] the console cannot be reported', e);
    }
  }
  // what the canvas of this platform has
  try {
    const c = canvas.getContext('2d');
    platformConsole.log(`[lupine] canvas: Path2D ${typeof g.Path2D}, createPath2D ${typeof canvas.createPath2D}, roundRect ${typeof c.roundRect}, ellipse ${typeof c.ellipse}, createImage ${typeof canvas.createImage}, letterSpacing ${typeof c.letterSpacing}, filter ${typeof c.filter}, createConicGradient ${typeof c.createConicGradient}, getImageData ${typeof c.getImageData}, toDataURL ${typeof canvas.toDataURL}, OffscreenCanvas ${typeof wx.createOffscreenCanvas}`);
  } catch {}
  if (typeof wx.onError === 'function') wx.onError((e: any) => platformConsole.error(e && (e.message || e)));
  if (typeof wx.onUnhandledRejection === 'function') wx.onUnhandledRejection((e: any) => platformConsole.error('unhandled', e && (e.reason || e)));
};

export const boot = (start: () => void) => {
  // the first canvas is the screen; later ones are not shown
  const canvas = wx.createCanvas();
  const w0 = info();
  const scale = w0.pixelRatio || 2;
  canvas.width = Math.round(w0.windowWidth * scale);
  canvas.height = Math.round(w0.windowHeight * scale);
  const ctx = canvas.getContext('2d');
  const offscreen = (width: number, height: number) => {
    const c = typeof wx.createOffscreenCanvas === 'function' ? wx.createOffscreenCanvas({ type: '2d', width, height }) : wx.createCanvas();
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    return c;
  };
  setRuler(offscreen(1, 1).getContext('2d'));
  if (g.__lupineReport) report(String(g.__lupineReport), canvas);

  const mg = makeHost(
    {
      ctx,
      scale,
      offscreen,
      copy: (text) => wx.setClipboardData({ data: text }),
      loadImage: (src, done, fail) => {
        const image = wx.createImage();
        image.onload = () => done(image);
        image.onerror = (e: any) => fail(`image: ${src} ${(e && e.errMsg) || ''}`);
        image.src = assetFile(src);
      },
      frame: platformFrame,
      video: (o) =>
        typeof wx.createVideo === 'function'
          ? wx.createVideo({ x: o.x, y: o.y, width: o.width, height: o.height, src: o.src, loop: o.loop, muted: o.muted, controls: o.controls, showProgress: o.controls, showCenterPlayBtn: o.controls, objectFit: o.fit, autoplay: o.autoplay, backgroundColor: '#000000' })
          : null,
      keyboard: {
        show: (o) =>
          wx.showKeyboard({ defaultValue: o.value, maxLength: o.maxLength, multiple: o.multiple, confirmHold: o.multiple, confirmType: o.confirm === 'next' ? 'next' : o.confirm === 'search' ? 'search' : o.confirm === 'send' ? 'send' : o.confirm === 'go' ? 'go' : 'done' }),
        update: (value) => {
          try {
            wx.updateKeyboard({ value });
          } catch {}
        },
        hide: () => {
          try {
            wx.hideKeyboard({});
          } catch {}
        },
      },
    },
    emit,
    assetFile
  );

  wx.onTouchStart((e: any) => mg.touch('start', e.changedTouches || []));
  wx.onTouchMove((e: any) => mg.touch('move', e.changedTouches || []));
  wx.onTouchEnd((e: any) => mg.touch('end', e.changedTouches || []));
  wx.onTouchCancel((e: any) => mg.touch('cancel', e.changedTouches || []));
  wx.onKeyboardInput((e: any) => mg.keyboard.typed(String(e.value ?? '')));
  wx.onKeyboardConfirm((e: any) => mg.keyboard.confirmed(String(e.value ?? '')));
  wx.onKeyboardComplete(() => mg.keyboard.gone());

  // the status bar and the capsule (the menu button) of the game are over the top
  const windowText = () => {
    const w = info();
    let top = w.statusBarHeight || (w.safeArea && w.safeArea.top) || 0;
    // the row of the capsule (WindowInfo.bar)
    let bar = '0,0,0';
    try {
      const m = wx.getMenuButtonBoundingClientRect();
      if (m && m.bottom) {
        const status = w.statusBarHeight || 0;
        top = m.bottom + (m.top - status);
        bar = [status, top - status, Math.max(0, w.windowWidth - m.left)].join(',');
      }
    } catch {}
    const safe = w.safeArea || { bottom: w.windowHeight, left: 0, right: w.windowWidth };
    let dark = false;
    try {
      dark = (wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync()).theme === 'dark';
    } catch {}
    const bottom = Math.max(0, (w.screenHeight || w.windowHeight) - safe.bottom);
    return [w.windowWidth, w.windowHeight, top, Math.max(0, w.windowWidth - safe.right), bottom, safe.left || 0, dark ? 1 : 0, bar].join(',');
  };

  const language = (() => {
    try {
      return String((wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync()).language || 'zh_CN').replace('_', '-');
    } catch {
      return 'zh-CN';
    }
  })();
  const userData = (() => {
    try {
      return wx.env.USER_DATA_PATH;
    } catch {
      return 'wxfile://usr';
    }
  })();

  const yogaReady = loadYoga((imports) =>
    WXWebAssembly.instantiate('yoga/yoga.wasm', imports).then((r: any) => (r && r.instance) || r)
  );

  // the files that didn't fit in the main package (lupine-native minigame puts assets/ in a subpackage)
  const parts: string[] = g.__lupineSubpackages || [];
  const partsReady = Promise.all(
    parts.map(
      (name) =>
        new Promise<void>((done) =>
          wx.loadSubpackage({
            name,
            success: () => done(),
            fail: (e: any) => (console.error(`[lupine] subpackage ${name}: ${(e && e.errMsg) || e}`), done()),
          })
        )
    )
  );

  // a test: the runner says whether this is its first start (the storage starts empty) or a start once more (TEST RESTART)
  const testReady = g.__lupineReport
    ? new Promise<void>((done) =>
        wx.request({
          // (a GET can come from a cache)
          url: `${g.__lupineReport}/start?t=${Date.now()}`,
          method: 'POST',
          data: '',
          success: (r: any) => {
            if (r.data === 'fresh') wx.clearStorageSync();
            done();
          },
          fail: () => done(),
        })
      )
    : null;

  Promise.all([yogaReady, partsReady, testReady]).then(
    ([yoga]) => {
      let depth = 0;
      // after each turn of the app: microtasks (lupine's effects), then the layout
      let scheduled = false;
      const later = () => {
        if (scheduled) return;
        scheduled = true;
        Promise.resolve().then(() => {
          scheduled = false;
          if (depth === 0) tree.layout();
        });
      };
      const tree = makeTree(yoga, mg.host, (node, name, payload) => {
        depth++;
        try {
          emit(node, name, payload);
        } finally {
          depth--;
        }
      });
      tree.setScale(scale);
      const w = info();
      tree.setSize(w.windowWidth, w.windowHeight);
      mg.setSize(w.windowWidth, w.windowHeight);

      const wrap = <A extends any[], R>(fn: (...a: A) => R) => (...a: A): R => {
        const r = fn(...a);
        later();
        return r;
      };
      const testIds = (testID: string) => {
        let found = 0;
        mg.views.forEach((v) => {
          if (v.testID !== testID) return;
          // in the page
          let top = v;
          while (top.parent) top = top.parent;
          if (top.id === ROOT && v.id > found) found = v.id;
        });
        return found;
      };

      g.__lupine = {
        platform: 'minigame',
        js: true,
        language,
        root: ROOT,
        documents: `${userData}/documents`,
        cache: `${userData}/cache`,
        createNode: wrap(tree.createNode),
        setProp: wrap(tree.setProp),
        setStyle: wrap(tree.setStyle),
        listen: wrap(tree.listen),
        insert: wrap(tree.insert),
        remove: wrap(tree.remove),
        command: wrap(tree.command),
        setTimer: (id: number, ms: number) => platformTimeout(() => g.__lupineTimer(id), ms),
        log: (level: number, message: string) => (level >= 3 ? platformConsole.error(message) : level === 2 ? platformConsole.warn(message) : platformConsole.log(message)),
        windowInfo: windowText,
        getItem: (key: string) => {
          try {
            const v = wx.getStorageSync(`lupine.${key}`);
            return v === '' || v === undefined || v === null ? undefined : String(v);
          } catch {
            return undefined;
          }
        },
        setItem: (key: string, value: string | null) => {
          try {
            if (value === null || value === undefined) wx.removeStorageSync(`lupine.${key}`);
            else wx.setStorageSync(`lupine.${key}`, value);
          } catch {}
        },
        draw: () => {},
        paint: mg.paint,
        measure: (id: number) => {
          const f = tree.frameOf(id);
          const [x, y] = mg.pageOf(id);
          return [f.x, f.y, f.width, f.height, x, y].join(',');
        },
        requestFrame: () => mg.frame(() => g.__lupineFrame(Date.now())),
        fontsChanged: () => {
          mg.fontsChanged();
          tree.fontsChanged();
          later();
          // canvases are painted again, widths measured again (src/fonts.ts)
          emit(0, 'looks');
        },
        // wx.loadFont: a ttf file of the package or of the user; the canvas knows it by the name it gives back
        loadFont: async (family: string, src: string) => {
          const probe = offscreen(1, 1).getContext('2d');
          const width = (name: string) => {
            probe.font = `20px "${name}"`;
            return probe.measureText('abcdWMil').width;
          };
          // a font of a server: downloaded first (wx.loadFont takes files)
          const file = /^https?:/i.test(src) ? await download(src, '').catch(() => '') : assetFile(src);
          const name = file && wx.loadFont(file);
          if (!name) throw new Error(`font ${family}: cannot load ${src}`);
          // the DevTools load it a little later (a phone at once): until the canvas measures with it
          const before = width(`${name} \u0000`);
          for (let waited = 0; waited < 1500 && width(name) === before; waited += 50) await new Promise((r) => platformTimeout(r, 50));
          families.set(family, name);
        },
        // like performance.now(): from the start, not since 1970 (a GPU gives nothing for sin() of 1e9)
        now: () => Date.now() - timeOrigin,
        call: (id: number, name: string, ...args: any[]) => {
          callWx(name, args).then(
            (v) => g.__lupineAnswer(id, true, v),
            (e) => g.__lupineAnswer(id, false, e && (e.errMsg || e.message || e))
          );
        },
        callSync: (name: string, ...args: any[]) => callSyncWx(name, args),
        handle: () => ({}),
        test: (testID: string, action: string, arg?: unknown) => {
          tree.updateFrames();
          const id = testID ? testIds(testID) : ROOT;
          if (!id) return '<missing>';
          const r = mg.test(id, action, arg);
          later();
          return r;
        },
      };
      setEmitter((event, payload) => emit(0, event, payload));
      // the menu at the top right shares what the app's share() gave (its url comes back as onURL)
      try {
        wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] });
        wx.onShareAppMessage(() => shareMessage(true));
        wx.onShareTimeline?.(() => shareMessage(true));
      } catch {}

      if (typeof wx.onWindowResize === 'function')
        wx.onWindowResize(() => {
          const n = info();
          tree.setSize(n.windowWidth, n.windowHeight);
          mg.setSize(n.windowWidth, n.windowHeight);
          emit(0, 'resize', windowText());
          later();
        });
      wx.onShow?.(() => emit(0, 'resume'));
      wx.onHide?.(() => emit(0, 'pause'));

      // every event of the app is followed by a layout
      const event = g.__lupineEvent;
      start();
      const run = g.__lupineEvent;
      if (run && run !== event)
        g.__lupineEvent = (node: number, name: string, payload?: unknown) => {
          try {
            return run(node, name, payload);
          } finally {
            later();
          }
        };
      for (const k of ['__lupineTimer', '__lupineFrame', '__lupineAnswer']) {
        const fn = g[k];
        if (typeof fn === 'function')
          g[k] = (...a: any[]) => {
            try {
              return fn(...a);
            } finally {
              later();
            }
          };
      }
      tree.layout();
    },
    (e) => platformConsole.error('[lupine] yoga.wasm', e && (e.message || e.errMsg || e))
  );
};

export { platformConsole };
