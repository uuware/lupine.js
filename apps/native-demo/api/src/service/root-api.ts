import { ServerResponse } from 'http';
import { AdminApi, ApiHelper, ApiRouter, IApiBase, ServerRequest, StaticServer } from 'lupine.api';
import { addNote, deleteNote, getNote, listNotes } from './notes-api';
import { checkApi } from './check-api';
import { boardApi } from './board-api';

// /api/notes: the notes of the app; /api/check: what the checks of the gallery need; /api/board: a whiteboard for
// several people (a WebSocket); /api/admin: what /admin needs (DEV_ADMIN_USER / DEV_ADMIN_PASS of .env);
// everything else: the files of the web (the page, the app at /app/) and the pages rendered on the server.
export class RootApi implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    const api = new ApiRouter();
    // writing requests from a page of another site are refused (the app itself sends none, or this host)
    api.setFilter(async (req: ServerRequest, res: ServerResponse) => {
      const origin = req.headers.origin;
      if (!origin || req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return false;
      try {
        if (new URL(origin).host.toLowerCase() === (req.headers.host || '').toLowerCase()) return false;
      } catch {
        // not a URL
      }
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Forbidden: Invalid request origin.' }, 403);
      return true;
    });
    api.use('/admin', new AdminApi().getRouter());
    api.use('/check', checkApi());
    api.use('/board', boardApi());
    api.post('/notes/add', addNote);
    api.post('/notes/delete', deleteNote);
    api.get('/notes/:id', getNote);
    api.get('/notes', listNotes);
    this.router.use('/api', api);

    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
