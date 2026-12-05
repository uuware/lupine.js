import { RealtimeMember } from '../models/realtime-props';

// The state of the rooms, in the primary process (no IPC here, so it can be tested alone): the sockets of each app
// (limits), and the members of each room with the worker that has their socket.

export type RealtimeLimits = { maxConnections: number; maxPerIp: number };
type Member = RealtimeMember & { worker: number };

const key = (appName: string, channel: string) => `${appName}\n${channel}`;

export class RealtimeHub {
  private connections = new Map<string, { total: number; ips: Map<string, number> }>();
  private sockets = new Map<number, { appName: string; ip: string }[]>(); // per worker, to free them when it dies
  private rooms = new Map<string, Map<string, Member>>();

  constructor(private limits: RealtimeLimits) {}

  reserve(worker: number, appName: string, ip: string): boolean {
    const app = this.connections.get(appName) || { total: 0, ips: new Map<string, number>() };
    const fromIp = app.ips.get(ip) || 0;
    if (app.total >= this.limits.maxConnections || fromIp >= this.limits.maxPerIp) return false;
    app.total++;
    app.ips.set(ip, fromIp + 1);
    this.connections.set(appName, app);
    const list = this.sockets.get(worker) || [];
    list.push({ appName, ip });
    this.sockets.set(worker, list);
    return true;
  }

  release(worker: number, appName: string, ip: string) {
    const list = this.sockets.get(worker) || [];
    const index = list.findIndex((s) => s.appName === appName && s.ip === ip);
    if (index < 0) return;
    list.splice(index, 1);
    const app = this.connections.get(appName)!;
    app.total--;
    const fromIp = (app.ips.get(ip) || 1) - 1;
    if (fromIp) app.ips.set(ip, fromIp);
    else app.ips.delete(ip);
  }

  connectionCount(appName: string) {
    return this.connections.get(appName)?.total || 0;
  }

  join(worker: number, appName: string, channel: string, member: RealtimeMember, max: number): boolean {
    const room = this.rooms.get(key(appName, channel)) || new Map<string, Member>();
    if (!room.has(member.id) && room.size >= max) return false;
    room.set(member.id, { ...member, worker });
    this.rooms.set(key(appName, channel), room);
    return true;
  }

  leave(appName: string, channel: string, id: string): boolean {
    const room = this.rooms.get(key(appName, channel));
    if (!room || !room.delete(id)) return false;
    if (!room.size) this.rooms.delete(key(appName, channel));
    return true;
  }

  members(appName: string, channel: string): RealtimeMember[] {
    return [...(this.rooms.get(key(appName, channel))?.values() || [])].map(({ id, info }) => ({ id, info }));
  }

  /** The workers that have members of the room. */
  workersOf(appName: string, channel: string): number[] {
    return [...new Set([...(this.rooms.get(key(appName, channel))?.values() || [])].map((m) => m.worker))];
  }

  /** A worker died: its sockets are gone. Returns the rooms that lost members. */
  removeWorker(worker: number): { appName: string; channel: string }[] {
    for (const s of [...(this.sockets.get(worker) || [])]) this.release(worker, s.appName, s.ip);
    this.sockets.delete(worker);
    const changed: { appName: string; channel: string }[] = [];
    for (const [k, room] of this.rooms) {
      let lost = false;
      for (const [id, m] of room) if (m.worker === worker) lost = room.delete(id) || lost;
      if (!lost) continue;
      const [appName, channel] = k.split('\n');
      changed.push({ appName, channel });
      if (!room.size) this.rooms.delete(k);
    }
    return changed;
  }
}
