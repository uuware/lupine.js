// lupine-native bump --app=<app>: the next version for the stores, in the package.json of the app: the last number of
// "version" (1.1.0 -> 1.1.1) and lupineNative.build (8 -> 9; Google Play and the App Store want a higher one each time).
// --bump does the same right before a build. The code sees both as APP_VERSION and APP_BUILD.
const fs = require('fs');

/** Returns { from, to, build: [old, new] }; writes the file. Only the two values change, the rest of the text stays. */
exports.bump = (file) => {
  const text = fs.readFileSync(file, 'utf8');
  const pkg = JSON.parse(text);
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version || '');
  if (!m) throw new Error(`${file}: "version" is not like 1.2.3 (${pkg.version})`);
  if (!pkg.lupineNative) throw new Error(`${file}: no "lupineNative"`);
  const version = `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
  const before = Number(pkg.lupineNative.build || 1);
  const build = before + 1;

  let out = text.replace(/("version"\s*:\s*")[^"]*(")/, `$1${version}$2`);
  if (pkg.lupineNative.build !== undefined) {
    // the "build" inside "lupineNative": the first one after it
    const at = out.indexOf('"lupineNative"');
    out = out.slice(0, at) + out.slice(at).replace(/("build"\s*:\s*)\d+/, `$1${build}`);
  } else out = out.replace(/("lupineNative"\s*:\s*\{)(\s*)/, `$1$2"build": ${build},$2`);

  // only these two may have changed; otherwise the whole file is written anew
  const check = JSON.parse(out);
  const same = JSON.stringify({ ...check, version: pkg.version, lupineNative: { ...check.lupineNative, build: pkg.lupineNative.build } }) === JSON.stringify(pkg);
  if (check.version !== version || check.lupineNative.build !== build || !same) {
    const indent = /\n(\s+)"/.exec(text)?.[1] || '  ';
    out = JSON.stringify({ ...pkg, version, lupineNative: { ...pkg.lupineNative, build } }, null, indent) + '\n';
  }
  fs.writeFileSync(file, out);
  return { from: pkg.version, to: version, build: [before, build] };
};
