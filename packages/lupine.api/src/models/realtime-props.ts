// The rooms of WebSockets between the workers. A socket stays in the worker that accepted it, so the primary process
// keeps who is in which room (on which worker) and relays a message to the workers that have members of the room.
// The server's copy of lupine.api has the hub (appCache: AppCacheKeys.REALTIME); the apps' copies use it by this interface.

export type RealtimeMember = { id: string; info?: { [key: string]: any } };

/** What a worker receives: a message for a room, or its members after one came or left. */
export type RealtimeDelivery =
  | { kind: 'message'; channel: string; data: string; except?: string }
  | { kind: 'members'; channel: string; members: RealtimeMember[] };

export interface IRealtimeHub {
  /** A place for one more socket of the app (limits of the server); false: full. release() when the socket closes. */
  reserve(appName: string, ip: string): Promise<boolean>;
  release(appName: string, ip: string): void;
  /** Into a room that has at most max members: false when it is full. */
  join(appName: string, channel: string, member: RealtimeMember, max: number): Promise<{ ok: boolean; members: RealtimeMember[] }>;
  leave(appName: string, channel: string, id: string): void;
  /** To the members of the room on every worker (but except). */
  publish(appName: string, channel: string, data: string, except?: string): void;
  members(appName: string, channel: string): Promise<RealtimeMember[]>;
  /** The deliveries for the app's sockets on this worker; the same key again replaces the listener (a new copy of the API). */
  subscribe(appName: string, key: string, listener: (delivery: RealtimeDelivery) => void): () => void;
}
