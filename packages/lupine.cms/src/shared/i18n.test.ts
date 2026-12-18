import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addCmsTexts, cmsLanguages, cmsText, L } from './i18n';
import { errorText } from './collections';
import { labelOf } from '../blocks/registry';
import { zhDesigner } from '../i18n/zh-designer';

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
});
