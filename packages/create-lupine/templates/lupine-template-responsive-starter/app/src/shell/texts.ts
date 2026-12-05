import { addLnTexts, addTexts, lnZhHans, setLanguages } from 'lupine.native.components';
import { zhCN } from './locales/zh-CN';

// English is in the code: t('notes.empty', 'No notes yet'); here the other languages
addTexts('zh-CN', zhCN);
// and those of the controls (OK, Cancel, the months ...)
addLnTexts({ 'zh-Hans': lnZhHans });
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
]);
