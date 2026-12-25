---
title: lupine.api
sidebar:
  - text: 入门
    items:
      - /zh/lupine.api/overview
      - /zh/lupine.api/app
  - text: 应用的 API
    items:
      - /zh/lupine.api/routes
      - /zh/lupine.api/realtime
      - /zh/lupine.api/database
      - /zh/lupine.api/jobs
      - /zh/lupine.api/security
  - text: 运行
    items:
      - /zh/lupine.api/admin
      - /zh/lupine.api/deploy
---

# lupine.api

lupine.js 的 Node.js 后端：一个服务器同时服务多个应用和域名，提供它们的 API、网页文件，以及 [lupine.web](../lupine.web/overview) 页面的服务器端渲染（SSR）。

- [概览](overview)：它做什么、一个请求经过哪些环节、进程结构
- [服务器](app)：`apps/server`、`.env` 里的设置、端口、SSL、日志、目录
- [路由](routes)：`ApiModule`、`ApiRouter`、请求、响应、上传、静态文件
- [实时通信](realtime)：WebSocket，以及跨所有 worker 进程的房间
- [数据库](database)：SQLite、MySQL 等，辅助方法，共享的值
- [定时任务](jobs)：`defineJob`、多台服务器只跑一次、后台 Jobs 页
- [安全](security)：密码、会话、登录保护、密钥和文件权限
- [管理后台](admin)：`/admin`、各个页面、谁可以登录
- [部署](deploy)：打包、发布目录、更新、nginx、重启
