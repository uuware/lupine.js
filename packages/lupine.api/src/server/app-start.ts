import cluster from 'cluster';
import { WebProcessor } from './web-processor';
import { appHelper } from './app-helper';
import { processMessageFromPrimary, processMessageFromWorker } from './app-message';
import { WebServer } from './web-server';
import { processDevRequests } from './process-dev-requests';
import { DevServiceProxyServer } from './dev-service-proxy-server';
import { appCache } from './app-cache';
import { AppStartProps, ServerConfigProps, AppCacheGlobal, AppCacheKeys, ServerRequest } from '../models';
import { appStorage } from './app-shared-storage';
import { HostToPath } from './host-to-path';
import { _exitApp, cleanupAndExit, registerShutdownCloser } from './cleanup-exit';
import { receiveMessageFromLoader } from './app-message';
import { ServerResponse } from 'http';
import { loadSsrRoots } from './app-load-roots';
import { ServerControlProxyServer } from './server-control-proxy-server';
import { getRealtimeWorker, initRealtimePrimary } from './realtime';
import { getLoginGuardWorker, initLoginGuardPrimary } from './login-guard';
import { getSharedLimitWorker, initSharedLimitPrimary } from './shared-limit';
import { clientIpPolicy } from '../lib/utils/client-ip';
import { getJobLeaderWorker, initJobLeaderPrimary } from './job-leader';

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

// Don't use logger before set process message
class AppStart {
  debug: boolean = false;
  webServer: WebServer | undefined;

  getWorkerId() {
    return cluster.worker ? cluster.worker.id : -1;
  }

  async start(props: AppStartProps, webServer?: WebServer) {
    // if it's started from spawn, wait for old master to clear ports
    if (cluster.isPrimary && process.env.RESTARTING === '1') {
      console.log(`New app ${process.pid} RESTARTING.`);
      await new Promise((r) => setTimeout(r, 100));
    }

    this.debug = props.debug;
    appStorage.initializeIPC();
    this.bindProcess();

    appCache.set(AppCacheGlobal, AppCacheKeys.APP_DEBUG, props.debug);
    // appCache.set(AppCacheGlobal, AppCacheKeys.APP_ENV_FILE, props.appEnvFile);
    appCache.set(AppCacheGlobal, AppCacheKeys.START_TIME, new Date());
    appCache.set(AppCacheGlobal, AppCacheKeys.DEV_SERVICE_PROXY, DevServiceProxyServer);
    appCache.set(AppCacheGlobal, AppCacheKeys.SERVER_CONTROL_PROXY, ServerControlProxyServer);
    const appsList = props.apiConfig.webHostMap.map((item) => item.appName);
    appCache.set(AppCacheGlobal, AppCacheKeys.APP_LIST, appsList);

    this.webServer = webServer || new WebServer();
    appCache.set(AppCacheGlobal, AppCacheKeys.WEB_SERVER, this.webServer);

    const sslRootsMap = new Map<string, Set<string>>();
    console.log(`Loading SSR roots for ${process.pid}`);
    for (let appConfig of props.apiConfig.webHostMap) {
      const roots = new Set<string>();
      await loadSsrRoots(appConfig.webPath, roots);
      sslRootsMap.set(appConfig.webPath, roots);
    }
    appCache.set(AppCacheGlobal, AppCacheKeys.SSR_ROOTS, sslRootsMap);

    // call the Logger after initLog
    console.log(
      `${process.pid} - ${
        cluster.isPrimary ? 'Primary Process' : 'Worker Process'
      }, Starting Server, path: ${process.cwd()}`
    );

    // when it's cluster.isPrimary or props.debug, initialize the shared storage first
    if (cluster.isPrimary) {
      for (let appConfig of props.apiConfig.webHostMap) {
        await appStorage.load(appConfig.appName, appConfig.dataPath);
      }
    }

    if (!cluster.isPrimary) {
      console.log(`${process.pid} - Worker id ${this.getWorkerId()}`);

      process.on('message', processMessageFromPrimary);
      appCache.set(AppCacheGlobal, AppCacheKeys.REALTIME, getRealtimeWorker());
      appCache.set(AppCacheGlobal, AppCacheKeys.LOGIN_GUARD, getLoginGuardWorker());
      appCache.set(AppCacheGlobal, AppCacheKeys.JOB_LEADER, getJobLeaderWorker());
      appCache.set(AppCacheGlobal, AppCacheKeys.SHARED_LIMIT, getSharedLimitWorker());

      HostToPath.setHostToPathList(props.apiConfig.webHostMap);
      await appHelper.loadApi(props.apiConfig);
      await this.initServer(props.serverConfig, props.devToken);
    } else if (cluster.isPrimary) {
      const numCPUs = props.debug ? 1 : require('os').cpus().length;
      console.log(`${process.pid} - Primary Process is trying to fork ${numCPUs} processes`);

      receiveMessageFromLoader();
      initRealtimePrimary();
      initLoginGuardPrimary();
      initJobLeaderPrimary();
      initSharedLimitPrimary();

      const spawnWorker = () => {
        const worker = cluster.fork();
        worker.on('message', (msg) => processMessageFromWorker(msg, worker));
        return worker;
      };

      for (let i = 0; i < numCPUs; i++) {
        spawnWorker();
      }

      cluster.on('exit', (worker: any) => {
        if (!_exitApp.isExiting && !_exitApp.isStopping) {
          console.log(`${worker.process.pid} - Worker died; starting a new one...`);
          spawnWorker();
        } else {
          console.log(`${worker.process.pid} - Worker exited during restart`);
        }
      });
    }
  }

  bindProcess() {
    if (cluster.isPrimary) {
      // it looks like the child processes are hung up here
      process.stdin.resume(); // so the program will not close instantly, keep isPrimary process running
    }
    // Emitted whenever a no-error-handler Promise is rejected
    process.on('unhandledRejection', (reason: string, promise) => {
      console.error(`${process.pid} - Process on unhandledRejection, reason: `, reason);
    });

    // do something when app is closing
    process.on('beforeExit', async () => {
      await cleanupAndExit();
    });
    process.on('exit', (ret) => {
      console.log(`${process.pid} - Process on exit, code: ${ret}`);
    });
    // catches uncaught exceptions
    process.on('uncaughtException', (err: Error) => {
      console.error(`${process.pid} - Process on uncaughtException: `, err);
      console.error(err.stack);
    });
    // catches ctrl+c event and others
    ['SIGTERM', 'SIGHUP', 'SIGINT', 'SIGBREAK'].forEach((evt) => process.on(evt, cleanupAndExit));
    // output to a closed pipe (the dev tool that read it is gone) is not an uncaughtException
    process.stdout.on('error', () => {});
    process.stderr.on('error', () => {});
    if (cluster.isPrimary) this.endWithParent();
  }

  // The primary ends with the process that started it: the loader (killed or crashed), or lupine-build --dev
  // without a loader. Otherwise it keeps the ports with no one to stop it.
  endWithParent() {
    if (process.env.FROM_LOADER === '1') {
      process.on('disconnect', () => {
        console.log(`${process.pid} - The loader has ended.`);
        cleanupAndExit();
      });
      return;
    }
    const devParent = Number(process.env.LUPINE_DEV_PARENT_PID);
    if (devParent > 0) {
      setInterval(() => {
        try {
          process.kill(devParent, 0);
        } catch (err: any) {
          if (err.code === 'ESRCH') {
            console.log(`${process.pid} - lupine-build has ended.`);
            cleanupAndExit();
          }
        }
      }, 1000).unref();
    }
  }

  // what to know at the start (one worker says it)
  private warnAtStart(bindIp: string) {
    if (cluster.worker && cluster.worker.id > 1) return;
    console.log(`${process.pid} - Address of the clients: ${clientIpPolicy()}`);
    const open = [
      ...(process.env.NODE_ENV === 'development' || this.debug ? ['the tools of a development server (/debug, the bundles of the apps, answers with details)'] : []),
    ];
    if (open.length && !/^(127\.|::1$|localhost$)/.test(bindIp)) {
      console.warn(`${process.pid} - !!! This server listens on ${bindIp}, so other machines can reach it, with these open: ${open.join('; ')}. Not on the internet; BIND_IP=127.0.0.1 for this machine only.`);
    }
  }

  async initServer(config: ServerConfigProps, devToken: string) {
    const bindIp = config.bindIp || '::';
    this.warnAtStart(bindIp);
    const httpPort = config.httpPort;
    const httpsPort = config.httpsPort;
    const sslKeyPath = config.sslKeyPath || '';
    const sslCrtPath = config.sslCrtPath || '';
    const domainCerts = config.domainCerts;

    console.log(`${process.pid} - Starting Web Server, httpPort: ${httpPort}, httpsPort: ${httpsPort}`);
    // for dev to refresh the FE or stop the server
    if (devToken && devToken !== EMPTY_SHA256) {
      WebProcessor.enableDev('/debug', async (req: ServerRequest, res: ServerResponse, rootUrl?: string) => {
        await processDevRequests(req, res, rootUrl || '', this.debug, devToken);
        return true;
      });
    }
    this.webServer!.onUpgrade('/debug', (...args) => DevServiceProxyServer.handleUpgrade && DevServiceProxyServer.handleUpgrade(...args));

    const httpServer = httpPort && httpPort !== 0 && this.webServer!.startHttp(httpPort, bindIp);
    const heepsServer =
      httpsPort &&
      httpsPort !== 0 &&
      this.webServer!.startHttps(httpsPort, bindIp, sslKeyPath, sslCrtPath, domainCerts);

    const closeServer = (srv: any) =>
      new Promise<void>((resolve) => {
        if (!srv || typeof srv.close !== 'function') {
          resolve();
          return;
        }
        try {
          srv.close(() => resolve());
          srv.closeIdleConnections?.();
        } catch {
          resolve();
        }
      });

    registerShutdownCloser(async () => {
      console.log(`${process.pid} - Worker closing servers...`);
      await Promise.all([closeServer(httpServer), closeServer(heepsServer)]);
    });
  }
}

export const appStart = /* @__PURE__ */ new AppStart();
