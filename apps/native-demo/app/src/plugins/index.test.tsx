/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// The plugins on the real platform: are they linked, and do they answer?
import { decodeImage, files, native as bridge, Platform } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native';
import { AdMob, testUnits } from 'lupine.native.plugins/admob';
import { Alipay } from 'lupine.native.plugins/alipay';
import { createSession } from 'lupine.native.plugins/onnx';
import { Pdf } from 'lupine.native.plugins/pdf';
import { GoogleSignIn } from 'lupine.native.plugins/google-signin';
import { Purchases } from 'lupine.native.plugins/purchases';
import { Wechat } from 'lupine.native.plugins/wechat';
import { App, APP_ID, banner, LINK } from './plugins';

const native = globalThis.__lupine;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown = true) => {
  const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${actual}`}`);
};
const attempt = async (name: string, fn: () => Promise<unknown>, expected: unknown = true) => {
  const timeout = new Promise((_, fail) => setTimeout(() => fail(new Error('no answer')), 30000));
  check(name, await Promise.race([fn(), timeout]).catch((e: any) => `error: ${e.message || e}`), expected);
};

// a PDF of one page, 200 x 100 points, red
const tinyPdf = () => {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R >>'];
  const draw = '1 0 0 rg 0 0 200 100 re f';
  objects.push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  let text = '%PDF-1.4\n';
  const at: number[] = [];
  objects.forEach((o, i) => {
    at.push(text.length);
    text += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  return text + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
};

// harmony: the plugins of the variant that are there (pdf and onnx only when the variant has them)
const harmony = async () => {
  // the shell answers "not available on harmony yet" for a call no plugin takes
  const linked = (v: unknown) => !/on harmony yet/.test(String(v));
  const reach = (name: string, ...args: unknown[]) => bridge.call(name, ...args).then(String, (e: Error) => e.message);
  const registered = await Wechat.register(APP_ID, LINK).catch(String);
  check('wechat register', registered, true);
  await attempt('wechat installed', Wechat.isInstalled, (v: unknown) => typeof v === 'boolean');
  console.log(`TEST info wechat installed: ${await Wechat.isInstalled()}`);
  // calls that stay in the app: pay() and login() may bring up pages of the SDKs
  await attempt('wechat: the plugin', () => reach('wechat.none'), (v: unknown) => linked(v) && /wechat.none/.test(String(v)));
  await attempt('alipay: the plugin', () => reach('alipay.none'), (v: unknown) => linked(v) && /alipay.none/.test(String(v)));
  await attempt('purchases: IAP Kit', () => reach('purchases.configure', '', '', false), (v: unknown) => (console.log(`TEST info purchases: ${v}`), linked(v)));
  await attempt('purchases: offerings', () => reach('purchases.offerings'), (v: unknown) => /IAP Kit/.test(String(v)));
  // push: an answer (a token, or why not: the simulator, Firebase options of the demo), not none
  await attempt('push answers', () => bridge.call('push.token').then((t: unknown) => `token ${String(t).length}`, (e: Error) => e.message), (v: unknown) => (console.log(`TEST info push: ${v}`), /^token \d+|^push: /.test(String(v))));
  const pdf = `${files.cache}/tiny.pdf`;
  await files.write(pdf, tinyPdf());
  const pages = await Pdf.pages(pdf).catch((e: Error) => e.message);
  if (!linked(pages)) console.log('TEST info pdf: not in the variant');
  else {
    check('pdf pages', JSON.stringify(pages), JSON.stringify([{ width: 200, height: 100 }]));
    await attempt('pdf render', async () => {
      await Pdf.render(pdf, 0, 100, `${files.cache}/tiny.png`);
      const p = await decodeImage(`${files.cache}/tiny.png`);
      const [r, g, b] = p.data.subarray(((p.height >> 1) * p.width + (p.width >> 1)) * 4);
      return `${p.width}x${p.height} ${r > 200 && g < 60 && b < 60 ? 'red' : `${r},${g},${b}`}`;
    }, '100x50 red');
  }
  const onnx = await createSession(`${files.cache}/none.onnx`).then(() => 'opened', (e: Error) => e.message);
  if (!linked(onnx)) console.log('TEST info onnx: not in the variant');
  else check('onnx: the library is there', onnx, (v: unknown) => (console.log(`TEST info onnx: ${v}`), !/missing|too old|opened/.test(String(v))));
};

const main = async () => {
  runApp(App);
  await sleep(500);
  const mobile = Platform.OS === 'ios' || Platform.OS === 'android';
  const ohos = Platform.OS === 'harmony';
  check('available', [Wechat.available(), Alipay.available(), Purchases.available()].every((a) => a === (mobile || ohos)) && AdMob.available === mobile);
  check('google available', GoogleSignIn.available(), mobile || Platform.OS === 'macos');
  if (ohos) await harmony();
  else if (mobile) {
    const registered = await Wechat.register(APP_ID, LINK).catch(String);
    check('wechat register', registered, Platform.OS === 'android' ? await Wechat.isInstalled() : true); // Android: false without WeChat
    await attempt('wechat installed', Wechat.isInstalled, (v: unknown) => typeof v === 'boolean');
    console.log(`TEST info wechat installed: ${await Wechat.isInstalled()}`);
    await attempt('purchases answer', Purchases.customerInfo, (v: unknown) => /configure comes first/.test(String(v)));
    await attempt('admob initialize', AdMob.initialize, (v: unknown) => !/error/.test(String(v)));
    await attempt('admob interstitial', () => AdMob.load('interstitial', testUnits.interstitial), (v: unknown) => (console.log(`TEST info interstitial: ${v ?? 'loaded'}`), v !== 'error: no answer'));
    // push: an answer (a token, or why not: the simulator, Firebase options of the demo), not none
    await attempt('push answers', () => bridge.call('push.token').then((t: unknown) => `token ${String(t).length}`, (e: Error) => e.message), (v: unknown) => (console.log(`TEST info push: ${v}`), /^token \d+|^push: /.test(String(v))));
    for (let t = 0; t < 20000 && !banner(); t += 250) await sleep(250);
    console.log(`TEST info banner: ${banner()}`);
    check('admob banner', banner() !== '');
  } else {
    await attempt('admob rejects', AdMob.requestConsent, (v: unknown) => /not available/.test(String(v)));
  }
  await sleep(800);
  if (Platform.OS === 'macos' || Platform.OS === 'windows') native.test!('', 'screenshot', 'shot-01-plugins.png');
  else {
    console.log('SHOT 01-plugins');
    await sleep(2500);
  }
  console.log(`TEST RESULT ${failed ? "FAILED" : "PASSED"} ${passed} ok, ${failed} failed`);
};
main();
