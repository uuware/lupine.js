import { ServerResponse } from 'http';
import { ApiHelper, Logger, ServerRequest } from 'lupine.api';

// Every answer of the API: { status: 'ok' | 'error', code, message, ...data }. The message is English, for logs and
// curl; the app shows its own text for each code (app/src/shell/api.ts), in the language of the user.
const logger = new Logger('note-api');

export type Answer = { status: 'ok' | 'error'; code: string; message: string; [key: string]: unknown };

/** answers of one user are never cached */
export const send = (req: ServerRequest, res: ServerResponse, answer: Answer, httpStatus = 200) => {
  ApiHelper.sendJson(req, res, answer as any, httpStatus, { 'Cache-Control': 'no-store' });
  return true;
};

export const ok = (req: ServerRequest, res: ServerResponse, code: string, message: string, data: { [key: string]: unknown } = {}) =>
  send(req, res, { status: 'ok', code, message, ...data });

export const fail = (req: ServerRequest, res: ServerResponse, httpStatus: number, code: string, message: string, data: { [key: string]: unknown } = {}) =>
  send(req, res, { status: 'error', code, message, ...data }, httpStatus);

/** the JSON object of a POST, or undefined (no body, not JSON, an array) */
export const body = (req: ServerRequest): { [key: string]: unknown } | undefined => {
  const data = req.locals.json();
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as { [key: string]: unknown }) : undefined;
};

/** A route: an error (the database, a bug) is logged and answered with code server_error, without its details. */
export const route =
  (handler: (req: ServerRequest, res: ServerResponse) => Promise<boolean>) =>
  async (req: ServerRequest, res: ServerResponse): Promise<boolean> => {
    try {
      return await handler(req, res);
    } catch (e: any) {
      logger.error(`${req.method} ${req.locals.urlWithoutQuery}: ${e && e.message}`);
      if (!res.headersSent) fail(req, res, 500, 'server_error', 'Internal server error.');
      return true;
    }
  };
