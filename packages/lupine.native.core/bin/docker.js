// `lupine-native docker <platform> ...`: the same build in a Linux container (docker/Dockerfile), for Android, Windows and
// the web, without CMake, a JDK or the Android SDK on this computer. What it builds and downloads once stays in a volume.
const { execFileSync, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const core = fs.realpathSync(path.join(__dirname, '..'));

exports.run = (list) => {
  const platform = list.find((a) => !a.startsWith('--'));
  if (!['android', 'windows', 'web'].includes(platform)) throw new Error('lupine-native docker <android|windows|web> ...: Apple lets its platforms be built on a Mac only');
  if (process.platform === 'win32') throw new Error('lupine-native docker: on Windows build without it (Visual Studio, Android Studio)');
  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) throw new Error('Docker is not running (https://www.docker.com/products/docker-desktop)');
  // a new image when what it is made of changes
  const dir = path.join(core, 'docker');
  const hash = crypto.createHash('sha256').update(fs.readdirSync(dir).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n')).digest('hex').slice(0, 12);
  const image = `lupine-native:${hash}`;
  if (spawnSync('docker', ['image', 'inspect', image], { stdio: 'ignore' }).status !== 0) {
    console.log('[lupine-native] making the image once: Node, CMake, a JDK, the Android SDK and NDK (about 4 GB, some minutes)');
    execFileSync('docker', ['build', '-t', image, dir], { stdio: 'inherit' });
  }
  // the project and this package where they are here, so that paths and links stay the same
  const cwd = process.cwd();
  const mounts = [cwd, core].filter((m, i, all) => !all.some((o, j) => j !== i && m.startsWith(o + path.sep)) && all.indexOf(m) === i);
  const run = list.includes('--run');
  const owner = process.platform === 'linux' ? `${process.getuid()}:${process.getgid()}` : '';
  console.log(`[lupine-native] in Docker (${image}): ${list.filter((a) => a !== '--run').join(' ')}`);
  execFileSync('docker', ['run', '--rm', '--init', ...mounts.flatMap((m) => ['-v', `${m}:${m}`]), '-v', 'lupine-native-cache:/cache', '-w', cwd, '-e', `LUPINE_OWNER=${owner}`, image, path.join(core, 'bin/lupine-native.js'), ...list.filter((a) => a !== '--run')], { stdio: 'inherit' });
  if (run) console.log('[lupine-native] --run: a container has no screen and no devices. Android: adb install <apk>; Windows: Wine or Windows (see the documentation)');
};
