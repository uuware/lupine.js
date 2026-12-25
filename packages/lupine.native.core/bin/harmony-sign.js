// The signing of a HarmonyOS app: the sign-config.json5 that DevEco Studio writes, with two additions, so that one folder
// serves all apps and can lie anywhere: paths are relative to the file, and {id} in them is the bundle name. The key and
// the certificate are the same for all apps, but Huawei gives a profile (.p7b) to one bundle name only:
//   dist/cert/harmony/{sign-debug.json5, sign-release.json5, harmony.p12, material/, debug.cer, release.cer, <bundle name>-debug.p7b …}
// (material/ holds what the passwords are encrypted with; it has to lie beside the .p12)
const fs = require('fs');
const path = require('path');

/** wanted: 'debug', 'release' or a file (--signing), own: the file named by the app; root: where dist/cert is */
const find = ({ wanted, own, root = '.' }) => {
  const folder = path.resolve(root, 'dist/cert/harmony');
  if (/^(debug|release)$/.test(wanted || '')) {
    const file = path.join(folder, `sign-${wanted}.json5`);
    if (!fs.existsSync(file)) throw new Error(`[lupine-native] --signing=${wanted}: ${file} is missing`);
    return file;
  }
  return [wanted, own, path.join(folder, 'sign-release.json5'), path.resolve(root, 'dist/cert/harmony-sign-config.json5')].find((f) => f && fs.existsSync(f));
};
/** the text of the file for this app, its paths complete */
const read = (file, id) =>
  fs.readFileSync(file, 'utf8').replace(/(\b(storeFile|profile|certpath)\b["']?\s*:\s*)(["'])(.*?)\3/g, (_, start, key, quote, value) => {
    const full = path.resolve(path.dirname(file), value.replace(/\{id\}/g, id));
    if (!fs.existsSync(full))
      throw new Error(
        key === 'profile'
          ? `[lupine-native] no profile for ${id}: make one in AppGallery Connect (Certificates, IDs & Profiles) and save it as ${full}, or build with an id that has one (--id=)`
          : `[lupine-native] ${path.basename(file)}: ${full} is missing`
      );
    return `${start}${quote}${full.replace(/\\/g, '/')}${quote}`;
  });
module.exports = { find, read };
