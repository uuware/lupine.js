import { apiStorage, ApiHelper, ApiRouter, ServerRequest, WsRooms } from 'lupine.api';

// /api/board: a whiteboard for several people. GET /api/board/<room>: the strokes; WebSocket /api/board/ws/<room>?name=
// The strokes are temporary values of the server (a day, each its own key, so that two people never overwrite each
// other), the lines being drawn only go to the others. A room has at most 10 people; the 11th is closed: 4013 'full'.
//
// client -> server: {t:'move', id, width, pts:[x,y,...]} the new points of a line being drawn (0..1 of the board)
//                   {t:'stroke', stroke:{id, width, pts}} a finished line   {t:'clear'}
// server -> client: {t:'welcome', id, name, color, pid}   {t:'members', members:[{id, name, color}]}
//                   and the messages of the others, with their color: move, stroke, clear

export type Stroke = { id: string; color: string; width: number; pts: number[] };

const TTL = 24 * 3600;
const ROOM = /^[\w-]{1,32}$/;
const COLORS = ['#e5484d', '#1677ff', '#30a46c', '#f76b15', '#8e4ec6', '#12a594', '#d6409f', '#ffb224', '#3e63dd', '#71717a'];
const prefix = (room: string) => `board:${room}:`;

const points = (value: unknown): number[] | undefined => {
  if (!Array.isArray(value) || value.length % 2 || value.length > 4000) return undefined;
  const pts: number[] = [];
  for (const v of value) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    pts.push(Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000);
  }
  return pts;
};
const width = (value: unknown) => (typeof value === 'number' && value >= 1 && value <= 20 ? Math.round(value) : 3);
const id = (value: unknown) => String(value || '').slice(0, 64);

const rooms = new WsRooms('board', {
  maxPerRoom: 10,
  maxPayload: 64 * 1024,
  onMembers: (_room, members) => JSON.stringify({ t: 'members', members: members.map((m) => ({ id: m.id, ...m.info })) }),
  onMessage: async (client, text) => {
    let msg: any;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    const color = client.info.color;
    if (msg.t === 'move') {
      const pts = points(msg.pts);
      if (pts) rooms.publish(client.room, JSON.stringify({ t: 'move', id: id(msg.id), color, width: width(msg.width), pts }), client);
    } else if (msg.t === 'stroke') {
      const pts = points(msg.stroke?.pts);
      if (!pts || pts.length < 2) return;
      const stroke: Stroke = { id: id(msg.stroke.id), color, width: width(msg.stroke.width), pts };
      apiStorage.setTemp(`${prefix(client.room)}${Date.now().toString(36)}-${stroke.id}`, JSON.stringify(stroke), TTL);
      rooms.publish(client.room, JSON.stringify({ t: 'stroke', stroke }), client);
    } else if (msg.t === 'clear') {
      const all = await apiStorage.getTempWithPrefix(prefix(client.room));
      for (const key of Object.keys(all)) apiStorage.setTemp(key, undefined);
      rooms.publish(client.room, JSON.stringify({ t: 'clear', name: client.info.name }), client);
    }
  },
});

export const boardApi = () => {
  const router = new ApiRouter();
  router.ws('/ws/:room', async (req: ServerRequest) => {
    const room = req.locals.urlParameters.get('room', '');
    if (!ROOM.test(room)) return false;
    const name = (req.locals.query.get('name') || 'Guest').trim().slice(0, 20) || 'Guest';
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const client = await rooms.join(req, room, { name, color });
    client?.send(JSON.stringify({ t: 'welcome', id: client.id, name, color, pid: process.pid }));
    return true;
  });
  router.get('/:room', async (req: ServerRequest, res) => {
    const room = req.locals.urlParameters.get('room', '');
    if (!ROOM.test(room)) return ApiHelper.sendJson(req, res, { status: 'error', message: 'wrong room' }, 400);
    const all = await apiStorage.getTempWithPrefix(prefix(room));
    const strokes = Object.values(all).map((v) => JSON.parse(v) as Stroke);
    return ApiHelper.sendJson(req, res, { status: 'ok', strokes });
  });
  return router;
};
