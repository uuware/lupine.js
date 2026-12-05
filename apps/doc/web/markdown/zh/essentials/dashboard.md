---
title: Dashboard (管理面板)
---

# Dashboard

lupine.api 自带一个可扩充的管理面板（dev admin）：左边是分组菜单，右边是多个页签。它是应用里一个单独的入口（模板里是 `web/src/admin`，地址 `/admin`；见[一个应用，多个入口](../guide/install)）。在 `.env` 里设置 `DEV_ADMIN_USER` 和 `DEV_ADMIN_PASS` 后，打开 `/admin` 登录。

当前页面在地址里（`#group/item`），刷新后仍在原页；手机上菜单变成抽屉。

## 功能

### 控制台
- **Dashboard**：运行时间、内存、数据库、磁盘、应用，以及最近的操作。

### 内容
- **Menu / Page / Process List**：菜单、页面（可视化设计器）和流程。
- **Virtual Albums、Public Assets**：相册和公共资源。
- **Content Data**：内容数据的导入导出。

### 数据库
- **Table List**：表的列表。打开一个表可以筛选、增加、修改、删除行，导入和导出 CSV / JSON。密码、令牌这类列会遮住。
- **Create Tables**：运行建表脚本。
- **Run SQL**：运行任意 SQL。写操作会先询问，并记入操作记录。
- **Backups**：整库备份成 JSON（所有数据库），或复制 SQLite 文件；可以选表恢复，恢复在一个事务里完成。

清空或删除全部表之前，必须有 30 分钟内的备份，并输入确认词。

### 访问
- **Release**：把构建好的服务、API、网页发布到另一台服务器；刷新缓存、重新加载证书、重启、远程控制台。
- **Tokens**：API 令牌，只在创建时显示一次，可以设有效期。

### 服务器
- **Status、Server**：CPU、内存、事件循环，应用、证书，以及配置项的名字（不显示值）。
- **Logs**：查看和下载日志。
- **Audit Log**：登录和几乎所有修改的记录，保存在 `<data>/admin-audit.log`。
- **Files**：网页、数据和日志目录里的文件。
- **Config、Web / Api Settings**：运行时配置。
- **Shell**：在线终端，需要 `DEV_ENABLE_SHELL=true`。
- **Maintenance**：维护模式。开启后网页和 API 返回 503；静态文件、管理面板、已登录的管理员和允许的 IP 不受影响。应用在反向代理后面时，看到的地址是代理的地址，不要把它加进允许列表。

## 安全

| 设置 | 作用 |
| --- | --- |
| `DEV_ENABLE_SHELL=true` | 允许在线终端和远程命令 |
| `DEV_ENABLE_FILES=true` | Files 里还能看到构建好的服务和项目目录，包括 `.env` 和密钥文件；修改它们要再确认一次 |

两项默认都关闭。打开任何一项，就等于允许登录管理面板的人在服务器上运行代码。

服务器的 `.env` 只能通过管理面板修改时，可以把 `lupine.api/src/admin-api/admin-api-helper.ts` 开头的 `TEMPORARY_DEV_ADMIN` 改成 `true`：不管 `.env` 怎么写，两项都会打开，Files 里还会多出机器的根目录。用它构建、发布、做完要做的事，再改回 `false` 构建并发布一次。

## 扩展

在应用的管理入口里，用 `adminFrameHelper` 加菜单，用 `adminUi` 里的零件写页面：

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
  'contents' // 插在这一组之前；不写就放在最后
);
```

- `insertSubMenuItem(items, groupId, beforeId?)` 往已有的组里加一项。
- `setChineseAdminTopMenu()` 使用中文菜单。
- 一个页面给两种管理员用：开发者（`DEV_ADMIN_USER`）看到所有菜单；应用的管理员由 `setAppAdminHookCheckLogin(auth => ...)` 放行（API 用自己的 hook 再检查一次），只看到不带 `devAdmin: true` 的菜单：应用自己的，没有数据库、日志、发布。
- 页面跟着入口在地址里的目录走（地址的第一段，`/admin`）：`/admin/login`、`/admin/cms`。用 `setBase('/tools')` 可以换成别的。
- 样式都在 `.adm` 之下，类名以 `adm-` 开头，不影响应用自己的页面。
