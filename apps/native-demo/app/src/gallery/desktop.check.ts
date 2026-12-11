import { createOfflineAudioContext, desktop, files, paintPixels, Platform, setTitle, startProcess, storage } from 'lupine.native.core';
import { services } from 'lupine.native.core/services';

type Attempt = (name: string, fn: () => Promise<unknown>, expected?: unknown) => Promise<void>;

const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);
const windows = Platform.OS === 'windows';
const shell = (command: string) => (windows ? (['C:\\windows\\system32\\cmd.exe', ['/c', command]] as const) : (['/bin/sh', ['-c', command]] as const));
const run = async (command: string, env = {}) => {
  const [program, args] = shell(command);
  const p = startProcess(program, [...args], { env, output: true });
  const out = await p.read(1000);
  if (out) await p.read(1000);
  return `${out ? text(out).trim() : ''} ${await p.exit}`;
};

const programs = async (attempt: Attempt) => {
  await attempt('process: output and exit code', () => run(windows ? 'echo hello&& exit 3' : 'echo hello; exit 3'), 'hello 3');
  await attempt('process: environment', () => run(windows ? 'echo %LUPINE%' : 'echo $LUPINE', { LUPINE: 'a b "c"' }), 'a b "c" 0');
  await attempt('process: lines of errors', async () => {
    const lines: string[] = [];
    const [program, args] = shell(windows ? 'echo one 1>&2&& echo two 1>&2' : 'echo one >&2; echo two >&2');
    await startProcess(program, [...args], { onLine: (l) => lines.push(l.trim()) }).exit;
    return lines.join();
  }, 'one,two');
  await attempt('process: not there', async () => startProcess('/no/such/program'), (t: string) => /error: .*cannot start/.test(t));
  // 64 MB through a program, more than fits into its pipes (Windows has no cat; the video maker writes to ffmpeg there)
  if (!windows)
    await attempt('process: input with back pressure', async () => {
      const p = startProcess('/bin/cat', [], { output: true });
      const block = new Uint8Array(1 << 20);
      const count = 64;
      let written = 0;
      const writing = (async () => {
        for (let i = 0; i < count; i++, written++) await p.write(block);
        await p.closeInput();
      })();
      await new Promise((done) => setTimeout(done, 1000));
      const stopped = written;
      let sum = 0;
      for (let d: Uint8Array | null; (d = await p.read(1 << 20)); ) sum += d.length;
      await writing;
      return `${stopped < count} ${sum === count << 20} ${await p.exit}`;
    }, 'true true 0');
  await attempt('process: kill', async () => {
    const [program, args] = windows ? (['C:\\windows\\system32\\ping.exe', ['-n', '60', '127.0.0.1']] as const) : (['/bin/sleep', ['60']] as const);
    const p = startProcess(program, [...args]);
    setTimeout(p.kill, 200);
    const from = Date.now();
    const code = await p.exit;
    return Date.now() - from < 5000 && code !== 0;
  });
};

/** macOS, Windows; sound and pixels everywhere */
export const checkDesktop = async (attempt: Attempt) => {
  // a mini program has no OfflineAudioContext
  if (Platform.OS !== 'weapp' && Platform.OS !== 'douyin' && Platform.OS !== 'minigame') {
    await attempt('offline audio', async () => {
      const c = createOfflineAudioContext(2, 48000, 48000);
      const [osc, gain] = [c.createOscillator(), c.createGain()];
      osc.connect(gain);
      gain.connect(c.destination);
      gain.gain.setValueAtTime(0, 0);
      gain.gain.linearRampToValueAtTime(1, 0.5);
      osc.start(0.25);
      osc.stop(0.75);
      const b = await c.startRendering();
      const d: Float32Array = b.getChannelData(1);
      const peak = (a: number, e: number) => d.subarray(a * 48000, e * 48000).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      return [b.length, b.duration, peak(0, 0.24), peak(0.4, 0.45), peak(0.6, 0.7), peak(0.76, 1)].map((x) => Math.round(x * 10) / 10).join();
    }, '48000,1,0,0.9,1,0');
    await attempt('offline audio: to the last sample, a modulator that has ended', async () => {
      const c = createOfflineAudioContext(1, 4800, 48000);
      const [osc, lfo, depth] = [c.createOscillator(), c.createOscillator(), c.createGain()];
      osc.type = 'square';
      depth.gain.value = 5000;
      lfo.connect(depth);
      depth.connect(osc.frequency);
      osc.connect(c.destination);
      osc.start(0);
      lfo.start(0);
      lfo.stop(0.01);
      osc.stop(3333 / 48000);
      const d: Float32Array = (await c.startRendering()).getChannelData(0);
      // 440 Hz again: a half wave is 54 or 55 samples
      let [last, at, half] = [0, 0, 0];
      for (let i = 1; i < 3333; i++) {
        if (d[i]) last = i;
        if (i > 1500 && d[i] * d[i - 1] < 0) [half, at] = [at ? Math.max(half, i - at) : 0, i];
      }
      return `${last},${half},${d.subarray(3334).every((x) => x === 0)}`;
    }, (t: string) => /^333[12],5[456],true$/.test(t));
  }
  await attempt('paintPixels', async () => {
    const p = await paintPixels(4, 2, (ctx) => {
      ctx.fillStyle = '#ff8000';
      ctx.fillRect(0, 0, 4, 1);
      ctx.fillStyle = 'rgba(0,0,255,0.5)';
      ctx.fillRect(1, 1, 1, 1);
    });
    return [p.length, ...p.subarray(0, 4), ...p.subarray(16, 24)].join();
  }, (t: string) => /^32,255,128,0,255,0,0,0,0,0,0,255,12[78]$/.test(t));
  if (Platform.OS !== 'macos' && Platform.OS !== 'windows') return;
  await attempt('desktop: folders', async () => {
    const here = desktop.folder('program');
    return (await Promise.all([here, desktop.folder('home'), desktop.folder('videos'), desktop.folder('temp')].map((d) => files.exists(d)))).join() + ((await files.list(here)).some((n) => /^app\.(js|hbc|qbc)$|\.exe$/.test(n)) ? ',app' : '');
  }, (t: string) => /^true,true,(true|false),true,app$/.test(t));
  desktop.onDrop(() => {})();
  // the title of the window changes; stored values (the registry of Windows) stay where they are
  await attempt('desktop: the title of the window', async () => {
    const before = services().callSync('desktop.title');
    storage.set('title-check', 'kept');
    setTitle('Lupine 标题');
    const now = services().callSync('desktop.title');
    const kept = storage.get('title-check');
    setTitle(before);
    storage.set('title-check', null);
    return `${now} ${kept} ${services().callSync('desktop.title') === before}`;
  }, 'Lupine 标题 kept true');
  await programs(attempt);
};
