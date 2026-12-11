// The icon and the splash screen of an app: "lupineNative": { "icon": "assets/icon.png",
// "splash": { "image": "assets/logo.png", "backgroundColor": "#1677ff" } } in its package.json. What each platform needs
// is made from one square PNG, 1024 pixels wide.
const fs = require('fs');
const path = require('path');
const png = require('./png');

const read = (appDir, file, what) => {
  try {
    return png.decode(fs.readFileSync(path.join(appDir, file)));
  } catch (e) {
    throw new Error(`${what} ${file}: ${e.message}`);
  }
};

const parseColor = (text) => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (!hex) throw new Error(`splash.backgroundColor: ${text} isn't a color such as #1677ff`);
  const six = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1];
  return [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16));
};
const toHex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** -> { icon, background, splash: { color, image } | null, ... }, null if the app has neither */
const load = (appDir, config) => {
  if (!config.icon && !config.splash) return null;
  const icon = config.icon ? read(appDir, config.icon, 'icon') : null;
  if (icon && icon.width !== icon.height) throw new Error(`icon ${config.icon}: ${icon.width} x ${icon.height} isn't square`);
  if (icon && icon.width < 1024) console.log(`[lupine-native] icon ${config.icon}: ${icon.width} pixels are few, 1024 are best`);
  const color = config.splash ? parseColor(config.splash.backgroundColor || '#ffffff') : [255, 255, 255];
  const pixel = (x, y) => [...icon.data.subarray((y * icon.width + x) * 4, (y * icon.width + x) * 4 + 4)];
  // a picture up to its corners: around it, its color continues
  const full = !!icon && [[0, 0], [icon.width - 1, 0], [0, icon.height - 1], [icon.width - 1, icon.height - 1]].every(([x, y]) => pixel(x, y)[3] === 255);
  return {
    icon,
    full,
    background: full ? pixel(0, icon.height >> 1).slice(0, 3) : color,
    splash: config.splash ? { color, image: config.splash.image ? read(appDir, config.splash.image, 'splash.image') : null } : null,
  };
};

/** Writes what has changed, and removes what is not among the files any more. */
const write = (dir, files) => {
  for (const [name, data] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(data))) fs.writeFileSync(file, data);
  }
  const clean = (at) => {
    for (const name of fs.readdirSync(at)) {
      const file = path.join(at, name);
      if (fs.statSync(file).isDirectory()) clean(file);
      else if (!files[path.relative(dir, file).split(path.sep).join('/')]) fs.rmSync(file);
    }
  };
  if (fs.existsSync(dir)) clean(dir);
};
const json = (o) => JSON.stringify(o, null, 2) + '\n';
const square = (image, size) => png.resize(image, size, size);

/** An asset catalog. */
exports.ios = (appDir, config, outDir) => {
  const a = load(appDir, config);
  if (!a) return { LUPINE_CATALOG: '', LUPINE_ICON: '', LUPINE_LAUNCH_SCREEN: '<dict/>' };
  const catalog = path.join(outDir, 'images', 'Images.xcassets');
  const info = { author: 'lupine-native', version: 1 };
  const files = { 'Contents.json': json({ info }) };
  if (a.icon) {
    files['AppIcon.appiconset/Contents.json'] = json({ images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info });
    // the store takes none that are transparent
    files['AppIcon.appiconset/icon.png'] = png.encode(png.place(a.icon, 1024, 1024, 1024, a.background), true);
  }
  let launch = '<dict/>';
  if (a.splash) {
    const [red, green, blue] = a.splash.color.map((v) => (v / 255).toFixed(4));
    files['SplashColor.colorset/Contents.json'] = json({ colors: [{ idiom: 'universal', color: { 'color-space': 'srgb', components: { red, green, blue, alpha: '1.000' } } }], info });
    launch = '<dict><key>UIColorName</key><string>SplashColor</string>';
    if (a.splash.image) {
      files['Splash.imageset/Contents.json'] = json({ images: [1, 2, 3].map((k) => ({ filename: `splash@${k}x.png`, idiom: 'universal', scale: `${k}x` })), info });
      for (const k of [1, 2, 3]) files[`Splash.imageset/splash@${k}x.png`] = png.encode(png.place(a.splash.image, 200 * k, 200 * k, 200 * k));
      launch += '<key>UIImageName</key><string>Splash</string>';
    }
    launch += '</dict>';
  }
  write(catalog, files);
  return { LUPINE_CATALOG: catalog, LUPINE_ICON: a.icon ? 'AppIcon' : '', LUPINE_LAUNCH_SCREEN: launch };
};

/** A folder of resources. */
exports.android = (appDir, config, outDir) => {
  const a = load(appDir, config);
  if (!a) return { dir: '', icon: '' };
  const dir = path.join(outDir, 'images', 'res');
  const files = {};
  const colors = { splash: a.splash ? a.splash.color : [255, 255, 255], ic_launcher_background: a.background };
  files['values/colors_images.xml'] = `<resources>${Object.entries(colors).map(([k, c]) => `<color name="${k}">${toHex(c)}</color>`).join('')}</resources>\n`;
  if (a.icon) {
    Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }).forEach(([name, size]) => {
      const small = square(a.icon, size);
      files[`mipmap-${name}/ic_launcher.png`] = png.encode(a.full ? png.round(small, size * 0.2) : small);
    });
    // 108 dp, of which a mask shows 72
    files['drawable-xxxhdpi/ic_launcher_foreground.png'] = png.encode(png.place(a.icon, 432, 432, a.full ? 288 : 264));
    files['mipmap-anydpi-v26/ic_launcher.xml'] = '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_launcher_background" /><foreground android:drawable="@drawable/ic_launcher_foreground" /></adaptive-icon>\n';
  }
  if (a.splash) {
    const image = a.splash.image;
    if (image) {
      files['drawable-xxxhdpi/splash_image.png'] = png.encode(png.place(image, 800, 800, 800));
      // 288 dp, of which Android 12 shows a circle of 192
      files['drawable-xxxhdpi/splash_icon.png'] = png.encode(png.place(image, 1152, 1152, 540));
    }
    files['drawable/splash.xml'] = `<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item android:drawable="@color/splash" />${image ? '<item><bitmap android:gravity="center" android:src="@drawable/splash_image" /></item>' : ''}</layer-list>\n`;
    files['values/splash.xml'] = '<resources><style name="Splash" parent="App"><item name="android:windowBackground">@drawable/splash</item></style></resources>\n';
    files['values-v31/splash.xml'] = `<resources><style name="Splash" parent="App"><item name="android:windowSplashScreenBackground">@color/splash</item>${image ? '<item name="android:windowSplashScreenAnimatedIcon">@drawable/splash_icon</item>' : ''}</style></resources>\n`;
  }
  write(dir, files);
  return { dir, icon: a.icon ? '@mipmap/ic_launcher' : '' };
};

/** HarmonyOS: a layered icon (foreground and background, 1024 pixels; the system cuts a rounded square out of them) and
 * the icon of the start window. -> { files: { name: png }, background: '#rrggbb' } for resources/base/media */
exports.harmony = (appDir, config) => {
  const a = load(appDir, config);
  const color = a ? a.splash?.color || a.background : [22, 119, 255];
  const plain = (size, c) => {
    const data = Buffer.alloc(size * size * 4, 255);
    for (let i = 0; i < data.length; i += 4) data.set(c, i);
    return { width: size, height: size, data };
  };
  const files = {};
  files['background.png'] = png.encode(plain(1024, a ? a.background : color), true);
  // the visible part is about two thirds of it
  files['foreground.png'] = png.encode(a?.icon ? png.place(a.icon, 1024, 1024, a.full ? 1024 : 640) : { width: 1024, height: 1024, data: Buffer.alloc(1024 * 1024 * 4) });
  files['startIcon.png'] = png.encode(a?.splash?.image ? png.place(a.splash.image, 288, 288, 288) : a?.icon ? square(a.icon, 288) : plain(288, color));
  return { files, background: toHex(a?.splash ? a.splash.color : [255, 255, 255]) };
};

/** An .icns file. */
exports.macos = (appDir, config, outDir) => {
  const a = load(appDir, config);
  if (!a || !a.icon) return { LUPINE_ICON: '' };
  // as the others in the Dock: a rounded square with a margin
  const base = a.full ? png.place(png.round(square(a.icon, 824), 185), 1024, 1024, 824) : square(a.icon, 1024);
  const entries = [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]].map(([type, size]) => {
    const data = png.encode(size === 1024 ? base : square(base, size));
    const head = Buffer.alloc(8);
    head.write(type, 0, 'latin1');
    head.writeUInt32BE(8 + data.length, 4);
    return Buffer.concat([head, data]);
  });
  const body = Buffer.concat(entries);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'latin1');
  head.writeUInt32BE(8 + body.length, 4);
  const dir = path.join(outDir, 'images');
  write(dir, { 'icon.icns': Buffer.concat([head, body]) });
  return { LUPINE_ICON: path.join(dir, 'icon.icns') };
};

/** An .ico file of these sizes (rounded corners for a picture up to its corners). */
const ico = (a, sizes) => {
  const pictures = sizes.map((size) => png.encode(a.full ? png.round(square(a.icon, size), size * 0.12) : square(a.icon, size)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((size, i) => {
    const entry = 6 + 16 * i;
    head[entry] = head[entry + 1] = size & 255; // 0: 256
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(pictures[i].length, entry + 8);
    head.writeUInt32LE(at, entry + 12);
    at += pictures[i].length;
  });
  return Buffer.concat([head, ...pictures]);
};

/** An .ico file, and the resource script that names it. */
exports.windows = (appDir, config, outDir) => {
  const a = load(appDir, config);
  if (!a || !a.icon) return { LUPINE_ICON: '' };
  const dir = path.join(outDir, 'images');
  write(dir, { 'icon.ico': ico(a, [16, 24, 32, 48, 64, 128, 256]), 'icon.rc': '1 ICON "icon.ico"\n' });
  return { LUPINE_ICON: path.join(dir, 'icon.rc') };
};

/**
 * lupine-native icons: the icons of the site (lupine-build) from the same icon, into its web/assets (they are files of
 * the project: run it again after a new icon). Other files there stay. Returns the tags for index.html.
 */
exports.site = (appDir, config, dir) => {
  const a = load(appDir, config);
  if (!a || !a.icon) throw new Error('lupineNative.icon of the app is not set');
  const color = a.splash ? toHex(a.splash.color) : toHex(a.background);
  const name = config.title || config.name;
  const files = {
    'favicon.ico': ico(a, [16, 32, 48]),
    'favicon-16x16.png': png.encode(square(a.icon, 16)),
    'favicon-32x32.png': png.encode(square(a.icon, 32)),
    // iOS rounds the corners itself and wants no transparency
    'apple-touch-icon.png': png.encode(png.place(a.icon, 180, 180, 180, a.background), true),
    'android-chrome-192x192.png': png.encode(square(a.icon, 192)),
    'android-chrome-512x512.png': png.encode(square(a.icon, 512)),
    // for "add to home screen" and an installed web app; a site works without it
    'site.webmanifest': json({
      name,
      short_name: name,
      icons: [192, 512].map((size) => ({ src: `android-chrome-${size}x${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: a.full ? 'any maskable' : 'any' })),
      start_url: '/',
      theme_color: color,
      background_color: color,
      display: 'standalone',
    }),
  };
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), data);
  return [
    '<link rel="icon" href="{SUBDIR}/assets/favicon.ico" sizes="any" />',
    '<link rel="icon" type="image/png" sizes="32x32" href="{SUBDIR}/assets/favicon-32x32.png" />',
    '<link rel="icon" type="image/png" sizes="16x16" href="{SUBDIR}/assets/favicon-16x16.png" />',
    '<link rel="apple-touch-icon" sizes="180x180" href="{SUBDIR}/assets/apple-touch-icon.png" />',
    '<link rel="manifest" href="{SUBDIR}/assets/site.webmanifest" />',
    `<meta name="theme-color" content="${color}" />`,
  ];
};

/** Icons and a manifest next to index.html, which gets links to them. */
exports.web = (appDir, config, outDir) => {
  const a = load(appDir, config);
  if (!a) return;
  const color = a.splash ? toHex(a.splash.color) : '#ffffff';
  const manifest = { name: config.name, short_name: config.name, start_url: '.', display: 'standalone', background_color: color, theme_color: color, icons: [] };
  const links = [];
  if (a.icon) {
    for (const size of [192, 512]) {
      fs.writeFileSync(path.join(outDir, `icon-${size}.png`), png.encode(square(a.icon, size)));
      manifest.icons.push({ src: `icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: a.full ? 'any maskable' : 'any' });
    }
    fs.writeFileSync(path.join(outDir, 'favicon.png'), png.encode(square(a.icon, 64)));
    fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), png.encode(png.place(a.icon, 180, 180, 180, a.background), true));
    links.push('<link rel="icon" type="image/png" href="favicon.png" />', '<link rel="apple-touch-icon" href="apple-touch-icon.png" />');
  }
  fs.writeFileSync(path.join(outDir, 'manifest.webmanifest'), json(manifest));
  links.push('<link rel="manifest" href="manifest.webmanifest" />', `<meta name="theme-color" content="${color}" />`);
  const page = path.join(outDir, 'index.html');
  const html = fs.readFileSync(page, 'utf8');
  if (!/rel="manifest"/.test(html)) fs.writeFileSync(page, html.replace(/<\/head>/, `  ${links.join('\n    ')}\n  </head>`));
};
