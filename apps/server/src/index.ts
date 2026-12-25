// initApp should be called before any other logics, so need to avoid `export default new Class()`
import * as path from 'path';
import {
  CryptoUtils,
  HostToPathProps,
  appStart,
  getAppDbConfig,
  loadEnv,
  setAccessControlAllowHost,
} from 'lupine.api/server';
import { ServerEnvKeys } from './server-env-keys';

const listOf = (name: string) =>
  (process.env[name] || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

const initAndStartServer = async () => {
  const envFile = process.argv.find((i) => i.startsWith('--env='))?.substring(6) || '.env';
  // it can use "#!import file_name" to import another env file
  await loadEnv(envFile);

  const serverRootPath = path.resolve(process.env[ServerEnvKeys.SERVER_ROOT_PATH]!);
  const apps = (process.env[ServerEnvKeys.APPS] || '').split(',');
  const webRootMap: HostToPathProps[] = [];

  const domainCerts: Record<string, { key: string; cert: string }> = {};
  for (const app of apps) {
    const appHosts = listOf(`${ServerEnvKeys.DOMAINS}:${app}`);

    const appDbConfig = getAppDbConfig(app);

    webRootMap.push({
      appName: app,
      hosts: appHosts,
      // more hosts whose pages may call this app with cookies: a name, or *.example.com for its subdomains
      corsHosts: listOf(`${ServerEnvKeys.CORS_HOSTS}:${app}`),
      // web, data, api folders should be created in building process
      webPath: path.join(serverRootPath, app + '_web'),
      dataPath: path.join(serverRootPath, app + '_data'),
      apiPath: path.join(serverRootPath, app + '_api'),
      dbConfig: appDbConfig,
    });

    for (const domain of appHosts) {
      // an app at a path of a host (uuware.com/s) has the certificate of the host's app
      if (domain.includes('/')) continue;
      domainCerts[domain.replace(/^\*\./, '')] = {
        key: process.env[`${ServerEnvKeys.SSL_KEY_PATH}:${app}`] || '',
        cert: process.env[`${ServerEnvKeys.SSL_CRT_PATH}:${app}`] || '',
      };
    }
  }
  // the pages of localhost only on a dev server
  if (process.env[ServerEnvKeys.NODE_ENV] === 'development') setAccessControlAllowHost(['localhost', '127.0.0.1']);

  const bindIp = process.env[ServerEnvKeys.BIND_IP] || '::';
  // 0 to disable http/https server
  const httpPort = Number.parseInt(process.env[ServerEnvKeys.HTTP_PORT] || '0');
  const httpsPort = Number.parseInt(process.env[ServerEnvKeys.HTTPS_PORT] || '0');
  const sslKeyPath = process.env[ServerEnvKeys.SSL_KEY_PATH] || '';
  const sslCrtPath = process.env[ServerEnvKeys.SSL_CRT_PATH] || '';

  const rawDevToken = process.env['DEV_TOKEN'] || '';
  // Can't use log until initApp is called (after AppStart.start)
  await appStart.start({
    debug: process.env[ServerEnvKeys.NODE_ENV] === 'development',
    devToken: rawDevToken ? CryptoUtils.sha256(rawDevToken) : '',
    appEnvFile: envFile,
    apiConfig: {
      serverRoot: `${serverRootPath}`,
      webHostMap: webRootMap,
    },
    serverConfig: {
      bindIp,
      httpPort,
      httpsPort,
      sslKeyPath,
      sslCrtPath,
      domainCerts,
    },
  });
};
initAndStartServer();
