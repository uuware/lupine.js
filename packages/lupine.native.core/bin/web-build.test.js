const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');
const { appEnvOf, defines, readEnv, resolveExtensions, webEnvOf } = require('./web-build');

describe('web-build', () => {
  it('reads an env file as lupine-build does', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-env-'));
    fs.writeFileSync(path.join(dir, '.env'), 'WEB.API_PORT=11080\nSECRET=x\nLINES*=END\na\nb\nEND\n');
    fs.writeFileSync(path.join(dir, '.env.development'), '# comment\nNODE_ENV=development\nWEB.NODE_ENV=development\nWEB.TITLE=a=b\nWEB.TITLE+=c\n#!import .env\n');
    const env = readEnv(path.join(dir, '.env.development'));
    assert.equal(env.NODE_ENV, 'development');
    assert.equal(env['WEB.TITLE'], 'a=bc');
    assert.equal(env['WEB.API_PORT'], '11080');
    assert.equal(env.LINES, 'a\nb');
    assert.deepEqual(readEnv(path.join(dir, 'none')), {});
    fs.rmSync(dir, { recursive: true });
  });

  it('gives the code only the WEB. keys, those of the app last', () => {
    const web = webEnvOf({ 'WEB.A': '1', 'WEB.B': '2', SECRET: 'x', 'my-app.WEB.B': '3', 'other.WEB.C': '4' }, 'my-app');
    assert.deepEqual(web, { A: '1', B: '3' });
  });

  it('gives a native app the keys of lupineNative.env, those of the app first', () => {
    const env = { CMS_PACK_KEY: 'k', 'CMS_PACK_KEY:my-app': 'mine', OTHER: 'o', SECRET: 's', EMPTY: '' };
    assert.deepEqual(appEnvOf(env, 'my-app', ['CMS_PACK_KEY', 'OTHER', 'EMPTY', 'NONE']), { CMS_PACK_KEY: 'mine', OTHER: 'o' });
    assert.deepEqual(appEnvOf(env, 'another', ['CMS_PACK_KEY']), { CMS_PACK_KEY: 'k' });
    assert.deepEqual(appEnvOf(env, 'my-app', undefined), {});
  });

  it('puts the constants into the code', async () => {
    const define = defines({ nodeEnv: 'production', variant: 'store', version: '1.2.3', build: 7, webEnv: { API: 'x' } });
    const code = `if (process.env.NODE_ENV !== 'production') console.log('dev');
      console.log(APP_VARIANT, APP_VERSION, APP_BUILD, typeof __LUPINE_WEB_ENV__ === 'object' ? __LUPINE_WEB_ENV__.API : '');`;
    const result = await esbuild.transform(code, { define, minify: true });
    assert.ok(!result.code.includes('dev'), result.code);
    assert.ok(result.code.includes('"store","1.2.3",7,') && result.code.includes('API:"x"'), result.code);
  });

  it('takes the files of the platform first', () => {
    assert.deepEqual(resolveExtensions('web').slice(0, 2), ['.web.tsx', '.tsx']);
    assert.deepEqual(resolveExtensions('ios').slice(0, 3), ['.ios.tsx', '.native.tsx', '.tsx']);
  });
});
