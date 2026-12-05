/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// The plugins on the real platform: are they linked, and do they answer?
import { Platform } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native';
import { AdMob, testUnits } from 'lupine.native.plugins/admob';
import { Alipay } from 'lupine.native.plugins/alipay';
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

const main = async () => {
  runApp(App);
  await sleep(500);
  const mobile = Platform.OS === 'ios' || Platform.OS === 'android';
  check('available', [Wechat.available(), Alipay.available(), Purchases.available(), AdMob.available].every((a) => a === mobile));
  check('google available', GoogleSignIn.available(), mobile || Platform.OS === 'macos');
  if (mobile) {
    const registered = await Wechat.register(APP_ID, LINK).catch(String);
    check('wechat register', registered, Platform.OS === 'android' ? await Wechat.isInstalled() : true); // Android: false without WeChat
    await attempt('wechat installed', Wechat.isInstalled, (v: unknown) => typeof v === 'boolean');
    console.log(`TEST info wechat installed: ${await Wechat.isInstalled()}`);
    await attempt('purchases answer', Purchases.customerInfo, (v: unknown) => /configure comes first/.test(String(v)));
    await attempt('admob initialize', AdMob.initialize, (v: unknown) => !/error/.test(String(v)));
    await attempt('admob interstitial', () => AdMob.load('interstitial', testUnits.interstitial), (v: unknown) => (console.log(`TEST info interstitial: ${v ?? 'loaded'}`), v !== 'error: no answer'));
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
