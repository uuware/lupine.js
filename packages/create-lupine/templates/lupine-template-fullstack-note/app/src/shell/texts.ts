import { addLnTexts, addTexts, lnJa, lnZhHans, setLanguages } from 'lupine.native.components';
import { ja } from './locales/ja';
import { zhCN } from './locales/zh-CN';

// English is in the code: t('home.welcome', 'Welcome back'); here the other languages
addTexts('zh-CN', zhCN);
addTexts('ja', ja);
// and those of the controls
addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa });
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
  { code: 'ja', name: '日本語' },
]);
