// The web target of run.js: the built page in Chromium (headless), the lines of the console as the test runner collects them.
const path = require('path');

/** @returns the text of the log, as log.txt of the other targets */
module.exports = async (dir, seconds, pw) => {
  const browser = await pw.chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  let text = '';
  const done = new Promise((resolve) => {
    page.on('console', (m) => {
      text += `${m.text()}\n`;
      if (/TEST RESULT/.test(m.text())) resolve();
    });
    page.on('pageerror', (e) => (text += `TEST RESULT FAILED ${e}\n`, resolve()));
  });
  await page.goto(`file://${path.join(dir, 'index.html')}`);
  await Promise.race([done, new Promise((resolve) => setTimeout(resolve, seconds * 1000))]);
  await browser.close();
  return text;
};
