// Every component on the real platform: presses, fingers, values, and screenshots in light, dark and other languages.
// The examples and their tests are those of lupine.native.components/examples.
import { runApp } from 'lupine.native.core/native';
import { setLang, setThemePref } from 'lupine.native.components';
import { runExampleTests, tester } from 'lupine.native.components/examples/run';
import { App } from './app';

runApp(App);

(async () => {
  await tester.until(() => tester.exists('page-home'), 10000);
  setThemePref('light');
  setLang('en');
  await tester.shot('home');
  await runExampleTests({ looks: true });
})().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
