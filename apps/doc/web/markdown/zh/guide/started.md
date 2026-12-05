---
title: 快速开始
---

# 了解 Lupine.js

Lupine.js 是一套用 TypeScript 和 TSX 写应用的框架，没有虚拟 DOM，没有专用编译器，依赖极少。

| 包 | 用途 |
| --- | --- |
| `lupine.core` | 大家共用的部分：signal 和普通工具函数。`lupine.web` 和 `lupine.native.core` 都把它全部转出，应用从这两个包导入就行 |
| `lupine.web` | 网页前端：TSX、路由、CSS-in-JS、主题、SSR |
| `lupine.web.components` | 网页组件库（桌面和手机）；五端通用的组件在 `lupine.native.components` |
| `lupine.api` | Node.js 后端：多应用、路由、数据库、SSR、管理面板 |
| `lupine.press` | 用 Markdown 写文档站（这个站点就是） |
| `lupine.native.*` | 原生应用：iOS、Android、macOS、Windows，同一份代码也能编译成网页 |

## 第一个组件

```tsx
import { createSignal, CssProps } from 'lupine.web';

const Counter = () => {
  const [count, setCount] = createSignal(0);
  const css: CssProps = {
    padding: '20px',
    textAlign: 'center',
    button: { padding: '4px 16px', '&:hover': { color: 'red' } },
  };
  return (
    <div css={css}>
      <p>count: {count}</p>
      <button onClick={() => setCount(count() + 1)}>+1</button>
    </div>
  );
};
```

组件函数只运行一次；点击只更新那一处文字。注意是 `{count}`，不是 `{count()}`——原因见 [Signal](../essentials/signals)。

## 开始

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev
```

打开 [http://localhost:11080](http://localhost:11080)。原生应用见 [原生：开始](../native/started)。

## 接下来读什么

- [Signal 响应式](../essentials/signals)：状态、派生值、副作用
- [组件与渲染](../essentials/rendering)：条件、列表、异步内容、ref
- [表单](../essentials/forms) 与 [列表](../essentials/list)
- [SSR](../essentials/ssr)、[路由](../essentials/page-route)、[CSS-in-JS](../essentials/css-in-js)、[主题](../essentials/theme)
- [后端 API](../essentials/api)
- [组件](../lupine.web.components/index) 与 [原生应用](../native/overview)

## AI 辅助开发

项目里的 `.agents/skills/lupine-framework` 是一个技能（skill），写明了这个框架特有的规则：signal、CSS-in-JS、SSR、原生应用、后端。支持技能的 AI 助手会自动使用它；否则让 AI 写代码前先读它：

> 请先阅读 `.agents/skills/lupine-framework/SKILL.md`。创建一个“用户资料”组件，包含标准的设置列表（头像、姓名、邮箱）和一个保存按钮。
