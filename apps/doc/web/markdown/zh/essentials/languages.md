---
title: 多语言
---

# 多语言

多语言文字是 `lupine.core` 的一部分，网页和应用用法相同。英文写在代码里，其他语言另外添加。

```tsx
// texts.ts：在显示任何内容之前导入一次
import { addTexts, setLanguages } from 'lupine.web'; // 应用里：'lupine.native.components'

addTexts('zh-CN', {
  home: { title: '首页', hello: '你好，{name}' },
});
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
]);
```

```tsx
import { t, tr } from 'lupine.web';

const Home = (props: { name: string }) => (
  <section>
    <h1>{tr('home.title', 'Home')}</h1>
    <p>{tr('home.hello', 'Hello, {name}', { name: props.name })}</p>
  </section>
);

console.log(t('home.title', 'Home')); // 当前的文字："Home" 或 "首页"
```

| 函数 | 含义 |
| --- | --- |
| `t(key, english, params?)` | 当前语言下的文字；`{name}` 替换为 `params.name` |
| `tr(key, english, params?)` | 同上，但返回函数，用于 JSX 和 props：跟着语言变化 |
| `addTexts(code, texts)` | 某种语言的文字：分组（`{ home: { title: '...' } }`）、更深的分组，或带点的键（`{ 'home.title': '...' }`）。多次调用会累加；同一个键再写一次会替换 |
| `setLanguages(list)` | 可选的语言：代码（`'en'`）或 `{ code, name }`。第一个是后备语言。在显示任何内容之前调用一次 |
| `lang()` | 当前语言，`setLanguages` 中的一个（是 signal） |
| `setLang(code)` | 用户的选择：会被保存，所有 `tr` 都跟着变；`setLang(code, { keep: false })`：只是现在用（比如后台这样有自己语言的工具，不改变网站记住的语言） |
| `languages` | `setLanguages` 给出的 `[{ code, name }]`，用于语言选择 |
| `hasText(key, code?)` | 这种语言里有没有这个键的文字 |
| `languageNames`、`languageName(code)` | 各语言用自己的文字写的名字：`'简体中文'`、`'日本語'` … |
| `matchLanguage(tag, codes)` | 从 `codes` 里为 `zh-TW`、`pt` 这样的标签找出最合适的一个 |

查找文字的顺序：当前语言，然后它的基础语言（`pt-BR` 的 `pt`），然后 `setLanguages` 的第一个语言，然后 `addTexts('en', ...)`，最后是代码里的英文。`zh-CN`、`zh-SG` 和 `zh-Hans` 是同一种语言；`zh-TW`、`zh-HK` 和 `zh-Hant` 是另一种。

JSX 里要用 `tr`：`{t(...)}` 只读一次，不会随语言变化（见 [Signal](signals)）。

## 怎样决定语言

1. 用户用 `setLang` 选过的语言。
2. 否则用系统语言：网页上是浏览器的 `navigator.language`，应用里是设备的设置。
3. 在 `setLanguages` 的代码里找最匹配的；都不匹配时用第一个。

| | 用户的选择保存在 | 系统语言 |
| --- | --- | --- |
| 网页（`lupine.web`） | cookie `lang` | `navigator.language` |
| 应用（`lupine.native.components`） | `storage`（网页上就是同一个 cookie） | `lupine.native.core` 的 `language()` |
| 服务器渲染的页面 | 请求里的 cookie `lang` | 请求头 `Accept-Language` |

服务器按每个请求的语言渲染页面，所以送到浏览器的 HTML 已经是正确的语言。应用里要从 `lupine.native.components` 导入这些文字函数：它会告诉 `lupine.core` 应用把选择保存在哪里。

## 语言选择

网页：

```tsx
import { lang, languages, setLang } from 'lupine.web';

const LanguageSelect = () => (
  <select onChange={(e: any) => setLang(e.target.value)}>
    {languages.map((l) => (
      <option value={l.code} selected={() => lang() === l.code}>
        {l.name}
      </option>
    ))}
  </select>
);
```

应用里，用操作菜单：

```tsx
import { ActionSheet, lang, languages, Row, setLang, t, tr } from 'lupine.native.components';

const pickLang = async () => {
  const v = await ActionSheet.select({ title: t('settings.language', 'Language'), selected: lang(), options: languages.map((l) => ({ label: l.name, value: l.code })) });
  if (v) setLang(v);
};

const LanguageRow = () => (
  <Row label={tr('settings.language', 'Language')} value={() => languages.find((l) => l.code === lang())!.name} onPress={pickLang} />
);
```

## 组件自带的文字

`lupine.native.components` 的组件把自己的文字（确定、取消、搜索、月份 …）放在 `ln` 分组里，英文写在代码中。包里带有中文和日文；应用提供这些语言时把它们加上：

```ts
import { addLnTexts, lnJa, lnZhHans } from 'lupine.native.components';

addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa });
```

其他语言：`addTexts('de', { ln: { ok: 'OK', cancel: 'Abbrechen' } })`，键名参照 `lnZhHans`。

## 把文字放在文件里

模板为每种语言准备一个文件，并在 `app/src/shell/texts.ts` 里添加：

```ts
// app/src/shell/locales/zh-CN.ts
export const zhCN = {
  nav: { notes: '笔记', settings: '设置' },
  notes: { empty: '还没有笔记' },
};
```

```ts
// app/src/shell/texts.ts，在 app.tsx 里最先导入
import { addLnTexts, addTexts, lnZhHans, setLanguages } from 'lupine.native.components';
import { zhCN } from './locales/zh-CN';

addTexts('zh-CN', zhCN);
addLnTexts({ 'zh-Hans': lnZhHans });
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
]);
```

没有英文文件：英文就在代码里（`t('notes.empty', 'No notes yet')`）。

`isRtlLanguage(code)` 判断一种语言是否从右往左书写（阿拉伯语、希伯来语、波斯语、乌尔都语）。
