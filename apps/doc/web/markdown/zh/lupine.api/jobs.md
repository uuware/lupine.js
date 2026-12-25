---
title: 定时任务
---

# 定时任务

到点自己运行的事：每晚的报表、每小时的清理、整站备份。代码里给任务起名字、定时间；管理员在[后台](admin) Server Info > **Jobs**（只有 devadmin）能看到它、暂停、立即运行，或者改时间。

运作方式和 cron 一样（一个计时器每 30 秒看一次哪些到点了），但时间不是 cron 的五个字段，而是看得懂的对象：

```ts
import { defineJob } from 'lupine.api';

defineJob('daily-report', { at: ['07:00'], days: [1, 2, 3, 4, 5], tz: 'Asia/Shanghai' }, async ({ signal }) => {
  const n = await sendReport(signal);
  return `${n} sent`; // 和这次运行记录在一起
}, { label: 'Daily report', timeout: 600 });
```

| 时间 | |
| --- | --- |
| `{ every: 15 }` | 每 15 分钟，从零点算起：:00、:15、:30、:45（1 到 1440） |
| `{ at: ['03:30', '15:00'] }` | 每天这些时间 |
| `days: [1, 3, 5]` | 只在星期几（0 是星期日） |
| `monthDays: [1, 15, -1]` | 只在每月几号（-1 是最后一天） |
| `tz: 'Europe/Berlin'` | 按这个时区（默认服务器的）。夏令时：时钟跳过的时间在跳过之后马上运行，走两遍的时间只运行一次 |

| 选项 | |
| --- | --- |
| `label` | 在后台 Jobs 页显示的名字 |
| `timeout` | 秒（默认 3600）：超过就记为失败，`signal` 被中止，任务之后可以再运行 |
| `catchUp` | 服务器都没在运行时错过的那一次，服务器启动后补跑（只补最近一次）。不设时错过就算了 |
| `paused` | 先不运行，等管理员打开 |
| `quiet` | 正常结束又没返回东西（`undefined`、`0`、`false`、`''`）的运行不记录：给每分钟一次的任务用 |
| `notify` | `false`：失败时不发 `JOB_NOTIFY_URL`（任务自己会通知） |

函数拿到 `{ name, slot, by, signal }`：`slot` 是这一次该运行的时间（`2026-12-21T03:30`，时区里的当地时间），`by` 是 `schedule`、`admin` 或 `key`。返回的东西（文字、数字）记在这次运行里。

## 多台服务器

每台服务器上只有一个 worker 进程检查到点的任务（由主进程指定，它退出后换另一个）。每一次**在网站所有服务器和进程里只运行一次**：第一个抢到的（在数据库里，没有数据库时用数据目录里的文件）去跑，其他的什么也不做。同一个任务**不会同时跑两份**：上一次还在跑（不管在哪台服务器），这时到点的那一次记为 `skipped`。服务器中途停掉也不会一直占着：锁到任务的超时时间就失效。

某台服务器 `.env` 里写 `JOBS=off`：它不跑任何任务（其他服务器照常）。

## 运行记录和失败

每个任务保留最近 50 次运行（开始时间、用时、成功 / 失败 / 跳过、错误或返回的东西）。失败时调用 `onJobDone(fn)`（每次运行都会调用），并 POST 到 `JOB_NOTIFY_URL`（带 `text` 的 JSON：聊天工具的 webhook、ntfy；没设时用 `BACKUP_NOTIFY_URL`）。

## 管理员改的时间

后台 Jobs 页列出所有任务（你的、整站备份、lupine.cms 的：流程的后台队列、每个定时流程），以及时间、下次运行和上次结果。**Run now** 立即运行，**More** 里有：暂停 / 恢复、改时间（存在数据库里，盖过代码里的时间）、运行记录、恢复代码的时间。

也可以用 HTTP 调用，用 devadmin 的登录或钥匙（和 `lupine-backup` 一样：`Authorization: Bearer <Access tokens 页的令牌>`）：

```bash
H=(-H "Authorization: Bearer $TOKEN" -H "content-type: application/json")
curl -X POST https://shop.example.com/api/admin/jobs/list "${H[@]}" -d '{}'
curl -X POST https://shop.example.com/api/admin/jobs/run "${H[@]}" -d '{"name":"daily-report","wait":true}'
curl -X POST https://shop.example.com/api/admin/jobs/pause "${H[@]}" -d '{"name":"daily-report","paused":true}'
curl -X POST https://shop.example.com/api/admin/jobs/when "${H[@]}" -d '{"name":"daily-report","when":{"at":["08:00"]}}'
```

还有 `runs`、`reset`。

## 来自数据的任务

`defineJobSource(prefix, read)`：来自数据的任务，每次检查前重新读；名字以 `prefix` 开头，`read` 不再给出的就删掉。lupine.cms 的定时流程就是这样登记的（`flow:<名字>`）。

## 存在哪里

抢占记录、锁、运行记录和管理员改的时间都在 lupine.api 自己的表 `$__lupine_state` 里（第一次写入时才建），没有数据库时在 `<数据目录>/.lupine-state`（整站备份的时间和它的其他设置总是存在这个目录里）。这张表不进整站备份，恢复时也不动它。

另见：[数据库 › 备份](database)、[后台](admin)。
