---
title: Server
---

# Server

One server instance serves several apps: the domain selects the app with its API module, web files and data. On several CPU cores it starts several worker processes.

## Configuration

`apps/server` of the templates starts from `.env`, so usually nothing has to be changed:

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
# for one app only
DB_TYPE:my-app=sqlite
```

What the build makes of an app is in `SERVER_ROOT_PATH`: `my-app_web` (web), `my-app_api` (back end), `my-app_data` (data; the build doesn't touch it).

## Starting it yourself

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
    serverConfig: { bindIp: '::', httpPort: 8080, httpsPort: 0, sslKeyPath: '', sslCrtPath: '', domainCerts: {} }, // 0: off
  });
};
start();
```
