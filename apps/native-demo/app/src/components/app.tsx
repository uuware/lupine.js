import { addLnTexts, lnJa, lnZhHans, setLanguages } from 'lupine.native.components';
import { ExampleBrowser } from 'lupine.native.components/examples';

// The examples of lupine.native.components (with the browser of the package), in three languages.
addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa });
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
  { code: 'ja', name: '日本語' },
]);

export const App = () => <ExampleBrowser />;
