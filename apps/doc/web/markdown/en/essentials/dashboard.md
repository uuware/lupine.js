---
title: Dashboard
---

# Dashboard

lupine.api has an extensible admin panel (dev admin): a menu in groups on the left, and tabs on the right. It is an entry of the app of its own (`web/src/admin`, `/admin` in the templates; see [Several entry points of an app](../guide/install)). Set `DEV_ADMIN_USER` and `DEV_ADMIN_PASS` in `.env`, then open `/admin` and log in.

The current page is in the address (`#group/item`), so it is still open after a reload. On phones the menu is a drawer.

## Features

### Console
- **Dashboard**: uptime, memory, database, disk, apps, and the latest actions.

### Contents
- **Menu / Page / Process List**: menus, pages (with a visual designer) and processes.
- **Virtual Albums, Public Assets**: albums and public files.
- **Content Data**: export and import of contents.

### DB
- **Table List**: the tables. Open one to filter, add, change and delete rows, and to import and export CSV / JSON. Columns such as passwords and tokens are masked.
- **Create Tables**: runs the install scripts.
- **Run SQL**: any SQL. Writes ask first and are audited.
- **Backups**: the whole database as JSON (every database), or a copy of the SQLite file. Selected tables can be restored, in one transaction.

Emptying or dropping all tables needs a backup of the last 30 minutes and a typed word.

### Access
- **Release**: publishes the built server, APIs and web files to another server; refreshes caches, reloads certificates, restarts, opens a remote console.
- **Tokens**: API tokens. They are shown once, when created, and can expire.

### Server
- **Status, Server**: CPU, memory, event loop, apps, certificates, and the names (not the values) of the settings.
- **Logs**: view and download.
- **Audit Log**: logins and nearly all changes, kept in `<data>/admin-audit.log`.
- **Files**: the files of the web, data and log folders.
- **Config, Web / Api Settings**: settings at runtime.
- **Shell**: a terminal in the page; needs `DEV_ENABLE_SHELL=true`.
- **Maintenance**: pages and APIs answer 503. Static files, the admin panel, signed-in admins and the allowed addresses still pass. Behind a reverse proxy the address seen is the one of the proxy, so don't allow it.

## Security

| Setting | Effect |
| --- | --- |
| `DEV_ENABLE_SHELL=true` | allows the shell and remote commands |
| `DEV_ENABLE_FILES=true` | Files also shows the built server and the project folder with `.env` and key files; changing these asks again |

Both are off by default. With either one on, whoever can log in to the panel can run code on the server.

For a server whose `.env` can only be changed through the panel, `TEMPORARY_DEV_ADMIN = true` at the top of `lupine.api/src/admin-api/admin-api-helper.ts` turns both on whatever the `.env` says, and Files also shows the root folder of the machine. Build with it, deploy, do the work, then build with `false` and deploy again.

## Extending it

In the admin entry of an app, add menus with `adminFrameHelper` and write pages with the parts in `adminUi`:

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
  [
    {
      id: 'my-feature',
      text: 'My Feature',
      url: '',
      items: [{ id: 'hello', text: 'Hello', url: '', js: () => adminFrameHelper.addPanel('Hello', <HelloPage />) }],
    },
  ],
  'contents' // before this group; at the end if left out
);
```

- `insertSubMenuItem(items, groupId, beforeId?)` adds an item to an existing group.
- `setChineseAdminTopMenu()` switches the menu to Chinese.
- One page for two kinds of admins: the developer (`DEV_ADMIN_USER`) sees every menu; an admin of the app, whom `setAppAdminHookCheckLogin(auth => ...)` lets in (the API checks it again with its own hooks), sees the menus without `devAdmin: true`: those of the app, not the database, logs or releases.
- The pages follow the folder of the entry in the address (its first part, `/admin`): `/admin/login`, `/admin/cms`. `setBase('/tools')` sets another one.
- All styles are below `.adm` with classes that start with `adm-`, so pages of the apps keep their look.
