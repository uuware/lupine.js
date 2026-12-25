---
title: 本地通知
---

# 本地通知

应用自己安排的通知。需要 `permissions` 里的 `notifications`（Android），并请求权限。

```ts
import { notifications, onNotification } from 'lupine.native.core';
import { router } from 'lupine.native.components';

// 应用启动时登记：通知可能就是启动的原因
onNotification(({ id, data }) => {
  console.log(id);
  if (data?.page) router.push(data.page);
});

const remind = async () => {
  if ((await notifications.requestPermission()) !== 'granted') return;
  await notifications.schedule({
    id: 'daily',
    title: '该练习了',
    body: '今天 10 分钟',
    at: new Date(2030, 0, 1, 19, 0),
    repeat: 'day', // 或 'week'
    data: { page: '/practice' },
  });
  await notifications.schedule({ id: 'soon', title: '时间到', after: 60_000 });
};
const list = () => notifications.pending(); // id, title, body, at
const stop = () => notifications.cancel('daily');
const all = () => notifications.cancelAll();
const badge = () => notifications.setBadge(3); // iOS、macOS、安装的网页应用；0 去掉
```

- `source` 说明点击来自哪里：`'local'`（应用自己发的通知）、`'push'` 或 `'unknown'`。在 Android 和 HarmonyOS 上，别的应用可以伪造点击来启动你的应用，系统显示的推送看起来也一样：两者都是 `'unknown'`。遇到 `'unknown'` 只跳转到应用里的页面，不要直接付款、删除或发送。
- 同一个 `id` 会替换之前的。
- Android：时间会有几分钟误差；重启后恢复。
- Windows 和网页：只在应用运行时出现。
- 推送（服务器发送的通知）需要平台的 SDK，写成 [插件](write-plugin)。
