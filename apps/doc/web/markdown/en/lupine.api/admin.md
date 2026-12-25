---
title: Admin console
---

# Admin console

lupine.api has an admin console for the developer: the database, logs, files, settings, releases and the server, in the browser at `/admin`. The fullstack-starter template and `apps/native-demo` have it; it is made of two parts that you add to an app.

<img src="/lupine.js/assets/doc/admin/dashboard.png" width="100%" alt="The admin console: Dashboard">

## Adding it

The API: the router of `lupine.api` under `/api/admin`.

```ts
import { AdminApi, ApiRouter } from 'lupine.api';

const api = new ApiRouter();
api.use('/admin', new AdminApi().getRouter()); // api is mounted at /api: /api/admin/...
```

The pages: an entry of their own in `lupine.json`, for the browser only.

```json
{
  "index": "web/src/admin/index.tsx",
  "html": "web/src/admin/index.html",
  "outdir": "/admin",
  "env": "web"
}
```

```tsx
// web/src/admin/index.tsx
import { adminFrameHelper, baseUrl, devAdminPageRouter, fetchData } from 'lupine.api/admin';
import { bindRenderPageFunctions, bindRouter, PageProps, PageRouter, Redirect } from 'lupine.web';

const checkDevAdmin = async (props: PageProps) => {
  adminFrameHelper.setIsDevAdmin(false);
  if (typeof document === 'undefined') return <div></div>; // not rendered on the server
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  if (data?.json?.devLogin) {
    adminFrameHelper.setIsDevAdmin(true);
    return null;
  }
  return props.url === '/admin/login' ? null : Redirect({ url: '/admin/login' });
};

bindRenderPageFunctions({ fetchData, baseUrl });
const pageRouter = new PageRouter();
devAdminPageRouter.setFilter(checkDevAdmin);
pageRouter.use('/admin', devAdminPageRouter);
bindRouter(pageRouter);
```

`devAdminPageRouter` has `/admin/login` and the console itself. The pages follow the folder of their entry (the first part of the address); `adminFrameHelper.setBase('/tools')` sets another one.

## Who may sign in

| | Signs in with | Sees |
| --- | --- | --- |
| the developer | `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` (a `scrypt2$` hash), needs `DEV_CRYPTO_KEY` | every page |
| an admin of the app | what the app's hooks accept (fullstack-starter: `ADMIN_USER` / `ADMIN_PASS`) | the menus without `devAdmin: true`: the pages the app adds |

- The session of the developer is the cookie `_token_dev` (httpOnly, SameSite=strict, Secure on https). It lasts `DEV_ADMIN_SESSION_EXPIRE_DAYS` (90); `DEV_ADMIN_SESSION_INVALID_BEFORE` (a time in ms) ends the sessions that started before it. A sign-out ends the session on the server too; **Account › Sign out the other devices** ends all others.
- Every API of the console (`/api/admin/db`, `/files`, `/logs` ...) checks the session of the developer. An admin of the app only reaches the APIs of the app.
- Failed sign-ins lock the address for a while ([the login guard](security)), and sign-ins, failed sign-ins and the changes made in the console are written to `<app>_data/admin-audit.log` (five files of 5 MB). Failed sign-ins go to `admin-audit-failed.log`, the same one again within a minute as one line with a number, so that nobody can push the other entries out.
- The app lets its admins in with hooks: on the server `adminApiHelper.setAppAdminHookCheckLogin`, `setAppAdminHookSetCookie`, `setAppAdminHookLogout`, `setAppAdminHookEndOthers` (sign out the other devices); in the pages `adminFrameHelper.setAppAdminHookCheckLogin(authResponse => ...)`. See `api/src/service/user-api.ts` and `web/src/admin` of fullstack-starter.

## The pages

| Group | Page | |
| --- | --- | --- |
| Console | Dashboard | uptime, memory, database, disk, apps, recent activity |
| Contents | Virtual Albums, Public Assets | uploaded pictures and public files. Pages, menus, data and flows of a site: [lupine.cms](https://github.com/uuware/lupine.js/tree/main/packages/lupine.cms) adds a group of its own to the menu (Site) |
| DB | Table List | open a table: filter, add, change, delete rows; import and export CSV / JSON. Columns such as passwords, tokens and hashes are masked |
| | Create Tables | runs `<app>_data/resources/install.<DB_TYPE>.sql` |
| | Run SQL | any SQL; writes ask first and are audited |
| | Backups | all tables as gzipped JSON, or a copy of the SQLite file; restore chosen tables; the whole site now or every day, to S3, WebDAV, Dropbox, Google Drive, OneDrive, by mail ([Database](database)) |
| Access | Release | send a build to another server, refresh its cache, reload certificates, restart, read its logs |
| | Tokens | access tokens for releases; shown once, when made; may expire |
| Server Info | Status | CPU, memory, event loop, requests |
| | Server | apps, certificates, the names (not the values) of the settings in the env files |
| | Logs | view and download the log files |
| | Audit Log | who did what |
| | Files | the web, data and log folders of the app |
| | Settings, Web Settings, API Settings | `config.json` of the app ([Database](database)) |
| | Shell | a terminal in the page; needs `DEV_ENABLE_SHELL=true` |
| | Maintenance | the maintenance mode; removing expired tokens and old audit entries |
| | Cloud Storage | buckets, cloud drives and mailboxes with their keys (encrypted): add, connect, test; what uses them ([Database](database)) |
| | Jobs | the [jobs at times](jobs): next and last run, run now, pause, another time |
| Test, Help | Test Themes, Test CSS, Components, About | |

The address keeps the open page (`#group/item`), so a reload shows it again. On a phone the menu is a drawer.

<table><tr><td><img src="/lupine.js/assets/doc/admin/table.png" alt="Table List with a table open"></td><td><img src="/lupine.js/assets/doc/admin/release.png" alt="Release"></td></tr>
<tr><td><img src="/lupine.js/assets/doc/admin/logs.png" alt="Logs"></td><td><img src="/lupine.js/assets/doc/admin/sql.png" alt="Run SQL"></td></tr></table>

### Emptying tables and restoring

Emptying or dropping all tables needs a backup of the last 30 minutes and a typed word. A restore replaces the rows of the chosen tables in one transaction, after you type `REPLACE`.

### Maintenance mode

While it is on, pages and APIs of the app answer 503 with your message. Static files, the console and its API, signed-in admins and the addresses you allow still pass; the admins see a note in the bottom right corner of the site and of the console (the message, who turned it on, since when, until when). Behind a proxy, allow the addresses of the clients, never the address of the proxy.

With a database it is kept there, so every server of the site (pods) sees it within ten seconds. A backup of the site can turn it on while the file is made ([Database › The whole site](database)); it then ends by itself if the server stops, and it never turns off one that an admin turned on.

## Shell and files

| Key | |
| --- | --- |
| `DEV_ENABLE_SHELL=true` | the Shell page and "Run cmd" of the Release page |
| `DEV_ENABLE_FILES=true` | Files also shows the built server and the project folder, with `.env` and key files (changing those asks again) |

Both are off by default. With either one on, whoever can sign in to the console can run code on the server.

### TEMPORARY_DEV_ADMIN

For a server whose `.env` can only be changed through the console: `TEMPORARY_DEV_ADMIN = true` at the top of `src/admin-api/admin-api-helper.ts` of lupine.api turns on both, whatever `.env` says, and adds the root folder of the machine to Files. It is a constant in the code, not a key of `.env`: build with `true`, deploy, do the work, then build with `false` and deploy again. Never commit it as `true`.

## Pages of your own

```tsx
import { createSignal } from 'lupine.web';
import { adminFrameHelper, adminUi } from 'lupine.api/admin';

const { AdminPage, Card, Button } = adminUi;

const HelloPage = () => {
  const [count, setCount] = createSignal(0);
  return (
    <AdminPage>
      <Card title='Hello' actions={<Button icon='plus' onClick={() => setCount(count() + 1)}>Add</Button>}>
        <p>{count}</p>
      </Card>
    </AdminPage>
  );
};

adminFrameHelper.insertMenuItem(
  [{ id: 'shop', text: 'Shop', url: '', items: [{ id: 'hello', text: 'Hello', url: '', js: () => adminFrameHelper.addPanel('Hello', <HelloPage />) }] }],
  'contents' // before this group; at the end without it
);
```

- `insertSubMenuItem(items, groupId, beforeId?)` adds items to a group.
- A menu without `devAdmin: true` is shown to admins of the app too.
- `adminUi` also has `Table`, `Field`, `KeyValues`, `Pager`, `SearchBox`, `SelectBox`, `Notice`, `Meter`; `LogViewer` shows a log.
- `setChineseAdminTopMenu()` switches the menu to Chinese; `setConsoleTitle(title)` sets the title of the dashboard.
- The styles of the console are below `.adm`, with classes that start with `adm-`, so they don't change the pages of the app.

See also: [Security](security), [Deploy](deploy).
