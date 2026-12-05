const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const icons = require('./icons');
const png = require('./png');

const picture = (width, height, at) => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  return { width, height, data };
};
const pixel = (i, x, y) => [...i.data.subarray((y * i.width + x) * 4, (y * i.width + x) * 4 + 4)];

// a file as other programs write it: any depth, color type and filter
const file = (width, height, depth, color, lines, extra = []) => {
  const chunk = (type, body) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = depth;
  head[9] = color;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), ...extra.map(([t, b]) => chunk(t, Buffer.from(b))), chunk('IDAT', zlib.deflateSync(Buffer.from(lines.flat()))), chunk('IEND', Buffer.alloc(0))]);
};

describe('png', () => {
  it('what is written can be read again', () => {
    const image = picture(7, 5, (x, y) => [x * 30, y * 50, x * y, 255 - x * 10]);
    assert.deepEqual(png.decode(png.encode(image)), image);
    const opaque = png.decode(png.encode(image, true));
    assert.deepEqual(pixel(opaque, 6, 4), [180, 200, 24, 255]);
  });

  it('all filters', () => {
    // each line is 10 20 30 | 40 50 60, as stored by the filters 0 to 4
    const image = png.decode(file(2, 5, 8, 2, [[0, 10, 20, 30, 40, 50, 60], [1, 10, 20, 30, 30, 30, 30], [2, 0, 0, 0, 0, 0, 0], [3, 5, 10, 15, 15, 15, 15], [4, 0, 0, 0, 0, 0, 0]]));
    for (let y = 0; y < 5; y++) assert.deepEqual([pixel(image, 0, y), pixel(image, 1, y)], [[10, 20, 30, 255], [40, 50, 60, 255]], `filter ${y}`);
  });

  it('palettes, gray, 16 bits', () => {
    const palette = png.decode(file(3, 1, 2, 3, [[0, 0b00011000]], [['PLTE', [255, 0, 0, 0, 255, 0, 0, 0, 255]], ['tRNS', [255, 128]]]));
    assert.deepEqual([0, 1, 2].map((x) => pixel(palette, x, 0)), [[255, 0, 0, 255], [0, 255, 0, 128], [0, 0, 255, 255]]);
    const bits = png.decode(file(4, 1, 1, 0, [[0, 0b10100000]]));
    assert.deepEqual([0, 1, 2, 3].map((x) => pixel(bits, x, 0)[0]), [255, 0, 255, 0]);
    assert.deepEqual(pixel(png.decode(file(1, 1, 16, 6, [[0, 1, 99, 2, 99, 3, 99, 128, 99]])), 0, 0), [1, 2, 3, 128]);
  });

  it('interlaced files are refused', () => {
    const data = file(1, 1, 8, 6, [[0, 1, 2, 3, 4]]);
    data[28] = 1;
    assert.throws(() => png.decode(data), /interlac/);
    assert.throws(() => png.decode(Buffer.from('GIF89a....')), /not a PNG/);
  });

  it('smaller: areas; what is invisible has no color', () => {
    const small = png.resize(picture(4, 4, (x) => (x < 2 ? [200, 0, 0, 255] : [0, 255, 0, 0])), 2, 2);
    assert.deepEqual([pixel(small, 0, 0), pixel(small, 1, 0)[3]], [[200, 0, 0, 255], 0]);
    const mixed = png.resize(picture(2, 1, (x) => (x ? [0, 255, 0, 0] : [200, 0, 0, 255])), 1, 1);
    assert.deepEqual(pixel(mixed, 0, 0), [200, 0, 0, 128]);
    assert.deepEqual(pixel(png.resize(picture(3, 3, () => [9, 8, 7, 255]), 8, 5), 7, 4), [9, 8, 7, 255]);
  });

  it('in the middle, on a color, round', () => {
    const red = picture(10, 5, () => [255, 0, 0, 255]);
    const on = png.place(red, 20, 20, 10, [0, 0, 255]);
    assert.deepEqual([pixel(on, 10, 10), pixel(on, 0, 0), pixel(on, 10, 5)], [[255, 0, 0, 255], [0, 0, 255, 255], [0, 0, 255, 255]]);
    const round = png.round(picture(20, 20, () => [1, 2, 3, 255]), 10);
    assert.deepEqual([pixel(round, 0, 0)[3], pixel(round, 10, 10)[3], pixel(round, 10, 0)[3] > 200], [0, 255, true]);
  });
});

describe('icons', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-icons-'));
  fs.writeFileSync(path.join(dir, 'icon.png'), png.encode(picture(64, 64, (x) => (x < 32 ? [22, 119, 255, 255] : [0, 0, 0, 255]))));
  const config = { name: 'Test', icon: 'icon.png', splash: { image: 'icon.png', backgroundColor: '#1a2' } };
  const read = (...p) => fs.readFileSync(path.join(dir, 'out', ...p));

  it('nothing to do', () => {
    assert.deepEqual([icons.ios(dir, {}, dir).LUPINE_CATALOG, icons.macos(dir, {}, dir).LUPINE_ICON, icons.windows(dir, {}, dir).LUPINE_ICON, icons.android(dir, {}, dir).dir], ['', '', '', '']);
  });
  it('windows: the entries of the .ico point to pictures of their size', () => {
    icons.windows(dir, config, path.join(dir, 'out'));
    const ico = read('images', 'icon.ico');
    const n = ico.readUInt16LE(4);
    const sizes = Array.from({ length: n }, (_, i) => {
      const size = ico.readUInt32LE(6 + 16 * i + 8);
      const at = ico.readUInt32LE(6 + 16 * i + 12);
      const image = png.decode(ico.subarray(at, at + size));
      return `${ico[6 + 16 * i] || 256}:${image.width}`;
    });
    assert.deepEqual(sizes, [16, 24, 32, 48, 64, 128, 256].map((s) => `${s}:${s}`));
  });
  it('macos: the .icns is as long as it says', () => {
    icons.macos(dir, config, path.join(dir, 'out'));
    const icns = read('images', 'icon.icns');
    assert.equal(icns.readUInt32BE(4), icns.length);
    let at = 8;
    const types = [];
    for (; at < icns.length; at += icns.readUInt32BE(at + 4)) types.push(icns.toString('latin1', at, at + 4));
    assert.equal(at, icns.length);
    assert.equal(types.length, 8);
    assert.ok(!fs.existsSync(path.join(dir, 'out/images/icon.ico')), 'what is of no use any more is removed');
  });
  it('ios: opaque icon, launch screen', () => {
    const v = icons.ios(dir, config, path.join(dir, 'out'));
    assert.match(v.LUPINE_LAUNCH_SCREEN, /SplashColor.*Splash/);
    const icon = read('images', 'Images.xcassets', 'AppIcon.appiconset', 'icon.png');
    assert.deepEqual([png.decode(icon).width, icon[25]], [1024, 2]);
    assert.equal(JSON.parse(read('images', 'Images.xcassets', 'SplashColor.colorset', 'Contents.json')).colors[0].color.components.green, '0.6667');
  });
  it('android: sizes, the color of the icon continues around it', () => {
    icons.android(dir, config, path.join(dir, 'out'));
    assert.equal(png.decode(read('images', 'res', 'mipmap-xhdpi', 'ic_launcher.png')).width, 96);
    assert.match(read('images', 'res', 'values', 'colors_images.xml').toString(), /"splash">#11aa22<.*"ic_launcher_background">#1677ff</);
  });
  it('web: links once', () => {
    const out = path.join(dir, 'web');
    fs.mkdirSync(out);
    fs.writeFileSync(path.join(out, 'index.html'), '<html>\n  <head>\n    <title>x</title>\n  </head>\n</html>');
    icons.web(dir, config, out);
    icons.web(dir, config, out);
    assert.equal(fs.readFileSync(path.join(out, 'index.html'), 'utf8').match(/rel="manifest"/g).length, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'manifest.webmanifest'), 'utf8')).icons.length, 2);
  });
  it('errors tell which file', () => {
    assert.throws(() => icons.ios(dir, { icon: 'none.png' }, dir), /icon none\.png/);
    assert.throws(() => icons.ios(dir, { splash: { backgroundColor: 'blue' } }, dir), /backgroundColor/);
  });
});
