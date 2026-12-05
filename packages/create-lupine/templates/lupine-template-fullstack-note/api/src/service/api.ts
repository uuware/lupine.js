import { ServerResponse } from 'http';
import { ApiRouter, IApiBase, ServerRequest } from 'lupine.api';
import { fail, ok, route } from './answer';
import { addNote, deleteNote, listNotes, updateNote } from './notes-api';
import { login, logout, me, register } from './user-api';

// The routes under /api. What writes is a POST, and the notes need a session.
export class Api implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    // CSRF: a POST from a page of another site is refused. Browsers send Origin with every POST; the apps (iOS, Android,
    // macOS, Windows) send none, and they pass. The session cookie is SameSite=lax as well.
    this.router.setFilter(async (req: ServerRequest, res: ServerResponse) => {
      const method = (req.method || 'GET').toUpperCase();
      const origin = req.headers.origin;
      if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || !origin) return false;
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const originHostname = originHost.split(':')[0];
        const requestHost = (req.headers.host || '').toLowerCase();
        // the host names of the app (DOMAINS:<app>= of .env)
        const trustedHosts: string[] = (req.locals?.hostPath?.hosts || []).map((h: string) => h.toLowerCase());
        if (originHost === requestHost || trustedHosts.some((h) => originHostname === h || originHost === h || originHostname.endsWith('.' + h))) return false;
      } catch {
        // not a URL (Origin: null)
      }
      return fail(req, res, 403, 'forbidden_origin', 'Forbidden: invalid request origin.');
    });

    this.router.get('/health', route(async (req, res) => ok(req, res, 'ok', 'OK.')));

    // accounts
    this.router.post('/register', route(register));
    this.router.post('/login', route(login));
    this.router.post('/logout', route(logout));
    this.router.get('/me', route(me));

    // the notes of the signed-in user
    this.router.get('/notes', route(listNotes));
    this.router.post('/notes/add', route(addNote));
    this.router.post('/notes/update', route(updateNote));
    this.router.post('/notes/delete', route(deleteNote));

    // anything else under /api
    this.router.use('*', route(async (req, res) => fail(req, res, 404, 'not_found', 'No such route.')));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
