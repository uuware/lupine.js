import { IncomingMessage } from 'http';
import { Duplex } from 'stream';
import { MiniWebSocket } from './mini-web-socket';
import { ShellService } from './shell-service';
import { readCookies } from '../lib/utils/cookie-util';
import { CryptoUtils } from '../lib/utils/crypto';
import { DEV_ADMIN_SESSION_NAME, verifyDevAdminToken } from '../lib/utils/dev-session';
import { Logger } from '../lib/logger';
import { isSessionRevoked } from './session-revoke';
import { getAppCache, AppCacheGlobal, AppCacheKeys } from '../models/app-cache-props';
import { isDevShellEnabled } from '../admin-api/admin-api-helper';
import { nativeDevMessage } from '../lib/utils/native-dev-bundles';

const logger = new Logger('shell');

type DebugSocketAuth = {
  isDebug: boolean;
  isDevAdmin: boolean;
};

// This is only used in debug mode (no clusters)
export class DebugService {
  static clientRefreshFlag = Date.now();
  // Preserve WebSocket and shells across hot reloads by anchoring them to globalThis
  static miniWebSocket: MiniWebSocket =
    (globalThis as any).__lupine_debug_ws ||
    ((globalThis as any).__lupine_debug_ws = new MiniWebSocket(DebugService.onMessage.bind(DebugService)));
  static shellMap: Map<Duplex, ShellService> =
    (globalThis as any).__lupine_debug_shell ||
    ((globalThis as any).__lupine_debug_shell = new Map<Duplex, ShellService>());
  static socketAuthMap: WeakMap<Duplex, DebugSocketAuth> =
    (globalThis as any).__lupine_debug_auth ||
    ((globalThis as any).__lupine_debug_auth = new WeakMap<Duplex, DebugSocketAuth>());

  public static isUpgradeAuthorized(
    req: IncomingMessage
  ): { allowed: boolean; status?: number; isDebug: boolean; isDevAdmin: boolean } {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const hostHeader = typeof req.headers.host === 'string' ? req.headers.host : '';
    if (originHeader) {
      try {
        const originUrl = new URL(originHeader);
        if (!hostHeader || originUrl.host !== hostHeader) {
          return { allowed: false, status: 403, isDebug: false, isDevAdmin: false };
        }
      } catch {
        return { allowed: false, status: 403, isDebug: false, isDevAdmin: false };
      }
    }

    const appCache = getAppCache();
    const isDebug = Boolean(appCache && appCache.get(AppCacheGlobal, AppCacheKeys.APP_DEBUG));

    const cookies = readCookies(req);
    const devCookie = cookies[DEV_ADMIN_SESSION_NAME];
    const hasValidCookie = Boolean(devCookie && verifyDevAdminToken(devCookie).valid);

    // DEV_TOKEN is for the tools of a dev server; elsewhere only the session of the dev admin (its tries are counted)
    let hasValidQueryToken = false;
    const expectedDevToken = process.env.DEV_TOKEN;
    if (isDebug && expectedDevToken) {
      const headerTokenRaw = req.headers?.['x-dev-token'];
      let candidateToken = Array.isArray(headerTokenRaw) ? headerTokenRaw[0] : headerTokenRaw || '';
      if (!candidateToken && req.url) {
        try {
          const parsedUrl = new URL(req.url, 'http://localhost');
          candidateToken = parsedUrl.searchParams.get('t') || '';
        } catch {
          candidateToken = '';
        }
      }
      if (candidateToken) {
        const expectedSha256 = CryptoUtils.sha256(expectedDevToken);
        hasValidQueryToken = Boolean(
          CryptoUtils.timingSafeEqual(candidateToken, expectedDevToken) ||
            CryptoUtils.timingSafeEqual(candidateToken, expectedSha256)
        );
      }
    }

    const isDevAdmin = hasValidCookie || hasValidQueryToken;
    if (!isDebug && !isDevAdmin) {
      return { allowed: false, status: 401, isDebug, isDevAdmin };
    }

    return { allowed: true, isDebug, isDevAdmin };
  }

  public static onMessage(msg: string, socket: Duplex) {
    try {
      const auth = this.socketAuthMap.get(socket);
      if (!auth || (!auth.isDebug && !auth.isDevAdmin)) {
        return;
      }

      const json = JSON.parse(msg);
      if (json.message === 'get-flag') {
        this.miniWebSocket.sendMessage(
          socket,
          JSON.stringify({
            message: 'flag',
            flag: DebugService.clientRefreshFlag,
          })
        );
      } else if (json.message === 'native-version') {
        // lupine-native dev: which build of the native app is the newest one
        this.miniWebSocket.sendMessage(socket, nativeDevMessage(String(json.key || '')));
      } else if (json.message === 'shell') {
        if (!auth.isDevAdmin || !isDevShellEnabled()) {
          this.miniWebSocket.sendMessage(
            socket,
            JSON.stringify({
              message: 'shell-error',
              error: 'Shell execution is disabled or requires dev-admin authentication.',
            })
          );
          return;
        }
        let shell: ShellService;
        if (this.shellMap.get(socket)?.isRunning()) {
          shell = this.shellMap.get(socket)!;
        } else {
          shell = new ShellService(socket, this.miniWebSocket);
          this.shellMap.set(socket, shell);
          socket.on('close', () => {
            shell.stop();
            this.shellMap.delete(socket);
          });
        }
        logger.info(`cmd: ${String(json.cmd).slice(0, 500)}`);
        shell.cmd(String(json.cmd), json.mark === true);
      } else if (json.message === 'shell-stop') {
        this.shellMap.get(socket)?.stop();
        this.shellMap.delete(socket);
      }
    } catch (error) {
      console.error(error);
    }
  }

  public static async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    // a session that ended (signed out) is no session: asked first, as if the cookie wasn't there
    const cookie = readCookies(req)[DEV_ADMIN_SESSION_NAME];
    const session = cookie ? verifyDevAdminToken(cookie) : undefined;
    if (session?.valid && (await isSessionRevoked('dev', session.session, session.session.u, session.session.l).catch(() => true))) delete req.headers.cookie;
    if (socket.destroyed) return;
    const auth = this.isUpgradeAuthorized(req);
    if (!auth.allowed) {
      const statusLine = auth.status === 403 ? '403 Forbidden' : '401 Unauthorized';
      socket.write(`HTTP/1.1 ${statusLine}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
      return;
    }

    this.socketAuthMap.set(socket, { isDebug: auth.isDebug, isDevAdmin: auth.isDevAdmin });
    socket.on('close', () => {
      this.socketAuthMap.delete(socket);
    });
    this.miniWebSocket.handleUpgrade(req, socket, head);

    // socket.write(JSON.stringify({ message: 'flag', flag: DebugService.clientRefreshFlag }));
  }

  // broadcast to all frontend clients
  public static broadcastRefresh() {
    console.log(`${process.pid} - broadcast refresh request to clients.`);
    this.clientRefreshFlag = Date.now();
    const msg = { message: 'Refresh', flag: this.clientRefreshFlag };
    this.miniWebSocket.broadcast(JSON.stringify(msg));
  }
}

import { DevServiceProxy } from './dev-service-proxy';
DevServiceProxy.handleUpgrade = DebugService.handleUpgrade.bind(DebugService);
DevServiceProxy.broadcastRefresh = DebugService.broadcastRefresh.bind(DebugService);
DevServiceProxy.broadcast = (msg: string) => DebugService.miniWebSocket.broadcast(msg);
