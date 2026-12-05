import crypto from 'crypto';
import { Duplex } from 'stream';
import { AppCacheGlobal, AppCacheKeys, getAppCache } from '../models/app-cache-props';
import { ServerRequest } from '../models/locals-props';
import { IRealtimeHub, RealtimeDelivery, RealtimeMember } from '../models/realtime-props';
import { apiCache } from './api-cache';
import { asyncLocalStorage } from './async-storage';
import { MiniWebSocket } from './mini-web-socket';

// Rooms of WebSockets: whoever is in a room gets what is sent to it, on whichever worker the socket is. The primary
// process keeps the members and relays the messages (lupine.api's realtime hub), so a room has at most maxPerRoom members.
//
//   const board = new WsRooms('board', { maxPerRoom: 10, onMessage: (client, text) => board.publish(client.room, text, client) });
//   router.ws('/ws', async (req) => !!(await board.join(req, req.locals.query.get('room') || 'main')));

export interface WsClient {
  id: string;
  room: string;
  /** what the others see of it (members) */
  info: { [key: string]: any };
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type WsRoomsOptions = {
  /** members of one room (every worker together), 10 */
  maxPerRoom?: number;
  /** the largest message (bytes), 1 MB */
  maxPayload?: number;
  /** ping (ms), 30 s: a client that doesn't answer is closed */
  pingInterval?: number;
  /** subprotocols that the server speaks */
  protocols?: string[];
  onMessage?: (client: WsClient, text: string) => void | Promise<void>;
  onClose?: (client: WsClient, code?: number, reason?: string) => void | Promise<void>;
  /** after someone came or left: the text that the members of the room get (each worker sends it to its own) */
  onMembers?: (room: string, members: RealtimeMember[]) => string | void;
};

/**
 * The close code for a full room. Not 1013 (try again later): Apple's client (NSURLSession) knows only the codes up to
 * 1011, and reports others below 4000 as 1005.
 */
export const WS_ROOM_FULL = 4013;

const allRooms = new Set<WsRooms>();
/** a new copy of the API is loaded (unloadApi): the clients connect again to it */
export const closeAllWsRooms = () => {
  for (const rooms of allRooms) rooms.closeAll(1012, 'restart');
  allRooms.clear();
};

export class WsRooms {
  private ws: MiniWebSocket;
  private local = new Map<string, { client: WsClient; socket: Duplex; store: any; members?: string }>();
  private bySocket = new Map<Duplex, string>();
  private unsubscribe: (() => void) | undefined;

  constructor(private name: string, private options: WsRoomsOptions = {}) {
    this.ws = new MiniWebSocket(
      (text, socket) => {
        const entry = this.local.get(this.bySocket.get(socket) || '');
        if (entry && this.options.onMessage) this.run(entry.store, () => this.options.onMessage!(entry.client, text));
      },
      (socket, _status, code, reason) => this.gone(socket, code, reason),
      { maxPayload: options.maxPayload || 1024 * 1024, pingInterval: options.pingInterval ?? 30000, maxBuffered: 1024 * 1024, protocols: options.protocols }
    );
    allRooms.add(this);
  }

  private hub(): IRealtimeHub {
    const hub = getAppCache()?.get(AppCacheGlobal, AppCacheKeys.REALTIME);
    if (!hub) throw new Error('WsRooms needs the realtime hub of lupine.api (a server of the same version)');
    return hub;
  }
  private appName() {
    return apiCache.getAppData().appName;
  }
  private channel(room: string) {
    return `${this.name}:${room}`;
  }
  private run(store: any, fn: () => void | Promise<void>) {
    const failed = (e: any) => console.error(`WsRooms ${this.name}: `, e?.message || e);
    try {
      const result = store ? asyncLocalStorage.run(store, fn) : fn();
      if (result && typeof result.catch === 'function') result.catch(failed);
    } catch (e: any) {
      failed(e);
    }
  }

  private listen() {
    if (this.unsubscribe) return;
    const prefix = `${this.name}:`;
    this.unsubscribe = this.hub().subscribe(this.appName(), `ws-rooms:${this.name}`, (d: RealtimeDelivery) => {
      if (!d.channel.startsWith(prefix)) return;
      const room = d.channel.substring(prefix.length);
      if (d.kind === 'message') return this.sendLocal(room, d.data, d.except);
      this.membersTo(room, d.members);
    });
  }

  /**
   * In a handler of api.ws: the socket of the request into the room. undefined when it can't: the room is full (the
   * client gets close 4013 'full', WS_ROOM_FULL), or it isn't a WebSocket request.
   */
  async join(req: ServerRequest, room: string, info: { [key: string]: any } = {}): Promise<WsClient | undefined> {
    this.listen();
    const id = crypto.randomUUID();
    const store = asyncLocalStorage.getStore();
    const joined = await this.hub().join(this.appName(), this.channel(room), { id, info }, this.options.maxPerRoom || 10);
    // gone while the primary answered: never accepted, so it isn't kept in the clients of the socket server
    if (req.locals.upgrade?.socket.destroyed || !this.ws.accept(req)) {
      if (joined.ok) this.hub().leave(this.appName(), this.channel(room), id);
      return undefined;
    }
    const socket = req.locals.upgrade!.socket;
    if (!joined.ok) {
      this.ws.close(socket, WS_ROOM_FULL, 'full');
      return undefined;
    }
    const client: WsClient = {
      id,
      room,
      info,
      send: (data) => this.ws.sendMessage(socket, data),
      close: (code = 1000, reason = '') => this.ws.close(socket, code, reason),
    };
    this.local.set(id, { client, socket, store });
    this.bySocket.set(socket, id);
    // the members may have come before the socket was here
    this.membersTo(room, joined.members, id);
    if (socket.destroyed) this.gone(socket, 1006);
    return client;
  }

  // the text of onMembers to the clients of the room here (only once the same)
  private membersTo(room: string, members: RealtimeMember[], only?: string) {
    if (!this.options.onMembers) return;
    let text: string | void = undefined;
    try {
      text = this.options.onMembers(room, members);
    } catch (e: any) {
      console.error(`WsRooms ${this.name} onMembers: `, e?.message || e);
    }
    if (!text) return;
    for (const entry of this.local.values()) {
      if (entry.client.room !== room || (only && entry.client.id !== only) || entry.members === text) continue;
      entry.members = text;
      entry.client.send(text);
    }
  }

  private gone(socket: Duplex, code?: number, reason?: string) {
    const id = this.bySocket.get(socket);
    if (!id) return;
    this.bySocket.delete(socket);
    const entry = this.local.get(id)!;
    this.local.delete(id);
    this.hub().leave(this.appName(), this.channel(entry.client.room), id);
    if (this.options.onClose) this.run(entry.store, () => this.options.onClose!(entry.client, code, reason));
  }

  /** To everyone in the room, on every worker; except: one that doesn't get it (the sender). */
  publish(room: string, data: string, except?: WsClient | string) {
    this.hub().publish(this.appName(), this.channel(room), data, typeof except === 'string' ? except : except?.id);
  }

  /** Only to the clients of the room on this worker. */
  sendLocal(room: string, data: string, except?: string) {
    for (const { client } of this.local.values()) if (client.room === room && client.id !== except) client.send(data);
  }

  members(room: string): Promise<RealtimeMember[]> {
    return this.hub().members(this.appName(), this.channel(room));
  }

  closeAll(code = 1001, reason = '') {
    this.ws.closeAll(code, reason);
  }
}
