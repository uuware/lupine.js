---
layout: home
title: Lupine.js 文档
sidemenu-width: 260px
github-title: GitHub 仓库
github-link: https://github.com/uuware/lupine.js

lang:
  title: 简体中文
  id: zh

hero:
  name: Lupine.js
  text: 易用、快速、全栈
  tagline: 用 signal 和 TSX 写网页、后端和原生应用。
  actions:
    - theme: brand
      text: 快速开始
      link: /zh/guide/quick-start
    - theme: alt
      text: GitHub 仓库
      link: https://github.com/uuware/lupine.js

nav:
  - text: 指南
    link: /zh/guide/introduction
  - text: 网页
    link: /zh/lupine.web/overview
  - text: 原生应用
    link: /zh/native/overview
  - text: 服务器
    link: /zh/lupine.api/overview
  - text: CMS
    link: /zh/cms/overview
  - text: 演示
    link: /demo
    target: _blank

sidebar:
  - submenu: /zh/guide
  - submenu: /zh/essentials
  - submenu: /zh/lupine.web
  - submenu: /zh/lupine.web.components
  - submenu: /zh/native
  - submenu: /zh/native-components
  - submenu: /zh/lupine.api
  - submenu: /zh/lupine.press
  - submenu: /zh/cms
  - text: 文章
    items:
      - /zh/articles/introduce-lupine.js
      - /zh/articles/lupine-cms
      - /zh/articles/lupine-cms-apps
      - /zh/articles/lupine-cms-logic
      - /zh/articles/cross-platform-app
      - /zh/articles/lupine-native-5-platforms
      - /zh/articles/components-tour
      - /zh/articles/harmonyos-next
      - /zh/articles/mini-programs
      - /zh/articles/js-machine-code
      - /zh/articles/hot-reload
      - /zh/articles/ssr-comparison
      - /zh/articles/css-in-js-lupine.js
      - /zh/articles/lupine-image-editor
      - /zh/articles/lupine-pdf-editor
      - /zh/articles/lupine-notes-and-tools

styles:
  ':root': { '--primary-accent-color': '#0ac92a' }
  # body: { font-family: var(--font-family-base); }
  '.markdown-body ul': { list-style: disc, padding-left: 1.5rem }
  '.markdown-body ol': { list-style: decimal, padding-left: 1.5rem }
  '.markdown-body table': { display: block, overflow-x: auto, border-collapse: collapse, margin: 1rem 0 }
  '.markdown-body th, .markdown-body td': { padding: 6px 12px, text-align: left, vertical-align: top, border-bottom: 'var(--primary-border)' }
  '.markdown-body th': { font-weight: bold }
  '.markdown-body thead:not(:has(th:not(:empty)))': { display: none }
  '.markdown-body blockquote': { margin: 1rem 0, padding: 0.25rem 1rem, border-left: 4px solid var(--primary-accent-color) }
  '.markdown-body :not(pre) > code': { padding: 1px 5px, border-radius: 4px, background-color: var(--secondary-bg-color) }

features:
  - title: 响应式，没有虚拟 DOM
    details: '组件函数只运行一次，signal 变化时只更新读过它的那一处。没有专用编译器，最小的页面 gzip 后仅 7.1 KB。'
  - title: 全栈与 SSR
    details: 'lupine.api 是类似 Express 的后端，自带服务端渲染：首屏就是完整的 HTML、样式和主题。'
  - title: 五个平台
    details: 'lupine.native 用同一份 TSX 写 iOS、Android、macOS、Windows 和网页应用，直接使用原生控件。'
  - title: 组件齐全
    details: '应用和网页共用一套组件：表单、选择器、弹层、列表、图表、游戏，明暗主题、多语言；网页另有富文本、图片和 PDF 编辑器。'
  - title: 依赖极少
    details: '不引入庞大的依赖树，构建快，部署简单。'
  - title: 文档站
    details: 'lupine.press 把 Markdown 变成多语言的文档站，可以免费放在 GitHub Pages 上。'
---
