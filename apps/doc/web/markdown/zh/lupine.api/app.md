---
title: 服务器
---

# 服务器

一个服务器实例可以服务多个应用：按域名找到应用，加载它的 API 模块、网页和数据。多核 CPU 上会启动多个工作进程。

## 配置

模板里的 `apps/server` 已经按 `.env` 启动，通常不需要修改：

```ini
HTTP_PORT=11080
HTTPS_PORT=11083
BIND_IP=::
SERVER_ROOT_PATH=dist/server_root

APPS=my-app,other-app
DOMAINS:my-app=my-app.example.com,127.0.0.1
DOMAINS:other-app=*

SSL_KEY_PATH=dist/example.com+4-key.pem
SSL_CRT_PATH=dist/example.com+4.pem

DB_TYPE=sqlite
SQLITE_FILENAME=sqlite3.db
# 只对一个应用有效
DB_TYPE:my-app=sqlite
```

应用的构建结果在 `SERVER_ROOT_PATH` 下：`my-app_web`（网页）、`my-app_api`（后端）、`my-app_data`（数据，不会被构建覆盖）。

## 自己启动

```ts
import { appStart, getAppDbConfig, loadEnv } from 'lupine.api/server';
import * as path from 'path';

const start = async () => {
  await loadEnv('.env');
  const root = path.resolve(process.env['SERVER_ROOT_PATH']!);
  await appStart.start({
    debug: process.env['NODE_ENV'] === 'development',
    devToken: '',
    appEnvFile: '.env',
    apiConfig: {
      serverRoot: root,
      webHostMap: [
        {
          appName: 'my-app',
          hosts: ['localhost', 'my-app.example.com'],
          webPath: path.join(root, 'my-app_web'),
          dataPath: path.join(root, 'my-app_data'),
          apiPath: path.join(root, 'my-app_api'),
          dbConfig: getAppDbConfig('my-app'),
        },
      ],
    },
    serverConfig: { bindIp: '::', httpPort: 8080, httpsPort: 0, sslKeyPath: '', sslCrtPath: '', domainCerts: {} }, // 0：关闭
  });
};
start();
```
