import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addCmsTexts, cmsLanguages, cmsText, L, localized } from './i18n';
import { errorText } from './collections';
import { labelOf } from '../blocks/registry';
import { zhDesigner } from '../i18n/zh-designer';
import { zhSite } from '../i18n/zh-site';
import { pickText, resolveValue, textIn, withText } from './values';
import { splitLang } from './routes';

describe('languages', () => {
  it('a key in a language; else its base language; else the English of the code', () => {
    addCmsTexts('fr', { pages: { deleteId: 'Supprimer {id} ?' }, 'site.home': 'Accueil' });
    assert.equal(cmsText('pages.deleteId', 'Delete {id}?', 'fr', { id: 'home' }), 'Supprimer home ?');
    assert.equal(cmsText('site.home', 'Home', 'fr-CA'), 'Accueil');
    assert.equal(cmsText('site.tryAgain', 'Try again', 'fr'), 'Try again');
    assert.equal(cmsText('site.home', 'Home', 'zh-CN'), '首页');
    assert.equal(cmsText('nothing.here', 'Nothing {x}', 'de', { x: 1 }), 'Nothing 1');
    assert.deepEqual(cmsLanguages().slice(0, 1), ['en']);
    assert.ok(cmsLanguages().includes('fr') && cmsLanguages().includes('zh'));
  });
  it('texts of the code as defaults: shown in the language, copied into a page in its languages', () => {
    const s = { lang: 'zh', defaultLang: 'zh', scope: {} };
    assert.equal(resolveValue(L('site.home', 'Home'), s), '首页');
    assert.deepEqual(resolveValue([{ label: L('site.home', 'Home'), link: '/' }], { ...s, lang: 'en' }), [{ label: 'Home', link: '/' }]);
    assert.deepEqual(localized({ props: { title: L('site.home', 'Home'), n: 2 }, list: [L('site.home', 'Home')] }, ['zh', 'en']), {
      props: { title: { zh: '首页', en: 'Home' }, n: 2 },
      list: [{ zh: '首页', en: 'Home' }],
    });
  });
  it('labels of the code, errors of fields', () => {
    assert.equal(labelOf(L('site.home', 'Home'), 'zh'), '首页');
    assert.equal(labelOf(L('site.home', 'Home'), 'ja'), 'Home');
    assert.equal(labelOf({ en: 'Price', zh: '价格' }, 'zh'), '价格');
    assert.equal(labelOf('Price', 'zh'), 'Price');
    assert.equal(errorText({ error: 'too_long', params: { max: 5 } }, 'zh'), '最多 5 个字');
    assert.equal(errorText({ error: 'too_long', params: { max: 5 } }, 'en'), 'At most 5 characters');
    assert.equal(errorText({ error: 'format', params: { message: L('account.wrongPassword', 'The password is wrong') } }, 'zh'), '密码不对');
    assert.equal(errorText({ error: 'format', params: { message: 'Own words' } }, 'zh'), 'Own words');
  });
  it('the designer in Chinese: every key once, no empty text', () => {
    addCmsTexts('zh', zhDesigner);
    assert.equal(cmsText('style.allWidths', 'All widths', 'zh'), '全部宽度');
    const walk = (o: object): string[] => Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : walk(v)));
    assert.ok(walk(zhDesigner).every((s) => s.trim() !== ''));
  });
  it('keys and languages with the case ignored', () => {
    addCmsTexts('FR', { Pages: { saveAll: 'Tout enregistrer' } });
    assert.equal(cmsText('pages.saveall', 'Save all', 'fr'), 'Tout enregistrer');
    assert.equal(cmsText('PAGES.SAVEALL', 'Save all', 'Fr-ca'), 'Tout enregistrer');
    assert.equal(cmsText('site.HOME', 'Home', 'ZH-cn'), '首页');
    assert.equal(labelOf({ en: 'Price', 'zh-CN': '价格' }, 'zh-cn'), '价格');
    assert.equal(labelOf({ EN: 'Price', zh: '价格' }, 'ja'), 'Price');
    assert.equal(pickText({ en: 'Hello', 'zh-CN': '你好' }, 'zh-cn', 'en'), '你好');
    assert.equal(pickText({ en: 'Hello', zh: '你好' }, 'ZH-TW', 'en'), '你好');
    assert.equal(textIn({ en: 'Hello', 'zh-CN': '你好' }, 'zh-cn'), '你好');
    assert.deepEqual(withText({ en: 'Hello', 'zh-CN': '你好' }, 'zh-cn', '您好', 'en'), { en: 'Hello', 'zh-CN': '您好' });
    assert.equal(errorText({ error: 'format', params: { message: { en: 'Too early', 'zh-CN': '太早了' } } }, 'zh-cn'), '太早了');
    assert.deepEqual(splitLang('/zh-cn/about', ['en', 'zh-CN']), { lang: 'zh-CN', path: '/about' });
    assert.deepEqual(splitLang('/ZH-CN', ['en', 'zh-CN']), { lang: 'zh-CN', path: '/' });
    assert.deepEqual(splitLang('/EN/about', ['en', 'zh-CN']), { path: '/EN/about' });
  });
  it('no two keys of the Chinese files differ only in case', () => {
    const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [p + k] : keys(v, `${p}${k}.`)));
    for (const file of [zhSite, zhDesigner]) {
      const all = keys(file).map((k) => k.toLowerCase());
      assert.deepEqual(all.filter((k, i) => all.indexOf(k) !== i), []);
    }
  });
});
