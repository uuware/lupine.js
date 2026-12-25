---
title: Notifications
---

# Notifications

Notifications that the app itself schedules. They need `notifications` in `permissions` (Android), and the user's permission.

```ts
import { notifications, onNotification } from 'lupine.native.core';
import { router } from 'lupine.native.components';

// register it at the start: a notification may have started the app
onNotification(({ id, data }) => {
  console.log(id);
  if (data?.page) router.push(data.page);
});

const remind = async () => {
  if ((await notifications.requestPermission()) !== 'granted') return;
  await notifications.schedule({
    id: 'daily',
    title: 'Time to practice',
    body: '10 minutes today',
    at: new Date(2030, 0, 1, 19, 0),
    repeat: 'day', // or 'week'
    data: { page: '/practice' },
  });
  await notifications.schedule({ id: 'soon', title: 'Time is up', after: 60_000 });
};
const list = () => notifications.pending(); // id, title, body, at
const stop = () => notifications.cancel('daily');
const all = () => notifications.cancelAll();
const badge = () => notifications.setBadge(3); // iOS, macOS, installed web apps; 0 removes it
```

- `source` says where a tap comes from: `'local'` (made by the app itself), `'push'`, or `'unknown'`. On Android and HarmonyOS another app can start yours with a made-up tap, and a push that the system has shown looks the same: both are `'unknown'`. With `'unknown'` only open a page of the app; never pay, delete or send something.
- One with the same `id` is replaced.
- Android: within a few minutes of the time; they survive a restart.
- Windows and the web: only while the app runs.
- Push notifications (from a server) need the SDK of the platform: write a [plugin](write-plugin).
