---
title: Jobs at times
---

# Jobs at times

Work that runs by itself at a time: a report every night, a clean-up every hour, the backup of the site. The code names a job and its time; the admin can see it, pause it, run it now or give it another time (Server Info > **Jobs** in the [admin console](admin), for the dev admin only).

It works like cron (a timer looks every 30 seconds at what is due), but the times are plain objects, not cron's five fields:

```ts
import { defineJob } from 'lupine.api';

defineJob('daily-report', { at: ['07:00'], days: [1, 2, 3, 4, 5], tz: 'Asia/Shanghai' }, async ({ signal }) => {
  const n = await sendReport(signal);
  return `${n} sent`; // kept with the run
}, { label: 'Daily report', timeout: 600 });
```

| Time | |
| --- | --- |
| `{ every: 15 }` | every 15 minutes, counted from midnight: :00, :15, :30, :45 (1 to 1440) |
| `{ at: ['03:30', '15:00'] }` | every day at these times |
| `days: [1, 3, 5]` | only on these days of the week (0 = Sunday) |
| `monthDays: [1, 15, -1]` | only on these days of the month (-1 = the last day) |
| `tz: 'Europe/Berlin'` | in this time zone (default: the server's). Summer time: a time the clock skips runs right after the jump, a time it passes twice runs once |

| Option | |
| --- | --- |
| `label` | the name in Admin > Jobs |
| `timeout` | seconds (default 3600): then the run counts as failed, `signal` is aborted, and the job may run again |
| `catchUp` | a time missed while no server ran is made up when a server starts (only the last one). Without it, a missed time is skipped |
| `paused` | off until the admin turns it on |
| `quiet` | runs that end well and give nothing back (`undefined`, `0`, `false`, `''`) are not kept: for jobs of every minute |
| `notify` | `false`: no `JOB_NOTIFY_URL` when it fails (the job tells someone itself) |

The function gets `{ name, slot, by, signal }`: `slot` is the time it was due (`2026-12-21T03:30`, the local time of the zone), `by` is `schedule`, `admin` or `key`. What it returns (a text, a number) is kept with the run.

## Several servers

On each server one worker process looks for jobs that are due (the primary process says which; when it ends, another takes over). Each time runs **once over all servers and processes** of the site: the first one that claims it (in the database, or with a file in the data folder when there is no database) runs it; the others do nothing. A job never runs **twice at once**: while a run is going (on any server), a time that comes is kept as `skipped`. A server that stops halfway leaves no lock for long: the lock ends at the job's timeout.

`JOBS=off` in the `.env` of a server: it runs no jobs (the others do).

## Runs and failures

The last 50 runs of each job are kept (start, how long, ok / failed / skipped, the error or what it returned). A run that fails goes to `onJobDone(fn)` (every run) and to `JOB_NOTIFY_URL` (a POST of JSON with `text`: a chat webhook, ntfy; `BACKUP_NOTIFY_URL` is used when it is not set).

## The admin's times

Admin > Jobs lists every job (yours, the backup of the site, those of lupine.cms: the queue of flows, each flow with a schedule) with its time, the next run and the last result. **Run now**, and under **More**: pause / resume, another time (kept in the database, it wins over the code), the runs, and back to the code's time.

The same over HTTP, with the dev admin's session or a key (as `lupine-backup`: `Authorization: Bearer <token of Access tokens>`):

```bash
H=(-H "Authorization: Bearer $TOKEN" -H "content-type: application/json")
curl -X POST https://shop.example.com/api/admin/jobs/list "${H[@]}" -d '{}'
curl -X POST https://shop.example.com/api/admin/jobs/run "${H[@]}" -d '{"name":"daily-report","wait":true}'
curl -X POST https://shop.example.com/api/admin/jobs/pause "${H[@]}" -d '{"name":"daily-report","paused":true}'
curl -X POST https://shop.example.com/api/admin/jobs/when "${H[@]}" -d '{"name":"daily-report","when":{"at":["08:00"]}}'
```

Also `runs`, `reset`.

## Jobs from data

`defineJobSource(prefix, read)`: jobs that come from data, read again before each look; their names start with `prefix`, and those that `read` no longer gives are removed. lupine.cms gives the flows with a schedule this way (`flow:<name>`).

## Where it is kept

The claims, locks, runs and the admin's times are in lupine.api's own table `$__lupine_state` (made the first time something is written), or in `<data>/.lupine-state` without a database (the time of the backup of the site is always there, with its other settings). The table is not in backups of the site and a restore leaves it as it is.

See also: [Database › Backups](database), [Admin console](admin).
