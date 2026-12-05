---
title: lupine.web
sidebar:
  - items:
      - /zh/lupine.web/overview
      - /zh/lupine.web/routing
      - /zh/lupine.web/ssr
      - /zh/lupine.web/forms
      - /zh/lupine.web/responsive
      - /zh/lupine.web/reference
---

# lupine.web

用 TSX 写网页前端：页面、路由、CSS-in-JS、主题、多语言和页面 meta。页面先由 lupine.api 的服务器渲染（SSR），再在浏览器中渲染。signal、渲染和主题与原生应用共用，见 [基础](../essentials/signals)。

- [概览](overview)：入口文件、`index.html`、页面如何启动
- [路由](routing)：`PageRouter`、链接、跳转、标题
- [服务器端渲染](ssr)：服务器渲染什么、数据、Cookie、首个 HTML 里的主题和语言
- [表单](forms)：绑定 signal 的输入框、`createField`、校验、提交给 API
- [响应式页面](responsive)：断点、手机和桌面布局
- [参考](reference)：`lupine.web` 导出的全部内容
