---
title: 与 AI 协作
---

# 与 AI 助手协作

大模型熟悉 React，却不了解 lupine.js。不加引导时，它们会写 hook、`{count()}`、`className`，还会在原生代码里用 `document`。`create-lupine` 生成的每个项目都带有一个技能，告诉它们 lupine.js 是怎样工作的：

```text
.agents/skills/lupine-framework/
  SKILL.md                     最重要的规则，什么情况用哪个包
  references/
    reactivity-and-state.md    signal、生命周期、列表、表单、ref（网页和原生）
    styling-and-themes.md      CSS-in-JS、& 类名、主题、深色模式（网页）
    navigation-and-routing.md  路由、参数、SSR、环境（网页）
    mobile-interactions.md     操作菜单、对话框、返回键（手机上的网页）
    icon-handling.md           图标
    native-apps.md             原生组件、样式、导航、平台功能、测试、lupine-native
    backend-api.md             API 模块、数据库、SSR、管理后台
```

`SKILL.md` 很短；任务需要时，助手再去读对应的参考文件。

## 它讲了什么

- 状态是 signal；组件函数只运行一次；没有 hook，没有依赖数组。
- 传函数，不传结果：`{count}` 或 `{() => count() + 1}`，不要写 `{count()}`。
- 从哪个包导入：网页用 `lupine.web`，应用用 `lupine.native.core` 和 `lupine.native.components`（那里没有 DOM），服务器用 `lupine.api`。
- 带 `&` 的 CSS-in-JS，用主题变量而不是固定颜色，SSR 的规则。
- 构建、运行、测试应用的 `lupine-native` 命令。
- 改动前先读周围的代码，只改要求改的部分。

## 怎样使用

**会从 `.agents/skills` 加载技能的助手**会自己找到它：任务涉及 lupine.js 代码时会去读 `SKILL.md`。

**Claude Code** 从 `.claude/skills` 加载技能。把文件夹链接过去一次即可：

```bash
mkdir -p .claude/skills
ln -s ../../.agents/skills/lupine-framework .claude/skills/lupine-framework
```

（Windows 上直接复制这个文件夹。）

**其他助手**：先让它读这个技能，例如：

> 先阅读 `.agents/skills/lupine-framework/SKILL.md`。然后给应用加一个设置页面，里面有主题开关和语言选择。

也可以把第一句话写进助手每次都会读的说明文件里（比如 `AGENTS.md`）。

## 小提示

- 说清楚是哪一端：“网站的页面（lupine.web）”还是“应用的界面（lupine.native）”。两边规则不同：网页用 CSS-in-JS 和 HTML 元素，应用用 `View`、`Text` 和样式对象。
- 改完后让它运行应用的测试：`npx lupine-native test macos --app=my-app`。
- 项目里的技能是生成项目时那个 `create-lupine` 版本带的。最新版在仓库的 [`.agents/skills/lupine-framework`](https://github.com/uuware/lupine.js/tree/main/.agents/skills/lupine-framework) 里，复制过来覆盖即可更新。`--update-version` 不会更新它。
