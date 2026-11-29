import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiRouter } from './api-router';
import { ServerRequest } from '../models/locals-props';
import { ServerResponse } from 'http';

describe('ApiRouter Execution Engine', () => {
  const createMockReq = (method = 'GET'): ServerRequest =>
  ({
    method,
    locals: {},
  } as any);

  const createMockRes = (): ServerResponse => {
    let _writableEnded = false;
    let _status = 200;
    let _data = '';

    return {
      get writableEnded() {
        return _writableEnded;
      },
      set statusCode(val: number) {
        _status = val;
      },
      get statusCode() {
        return _status;
      },
      writeHead(status: number) {
        _status = status;
      },
      setHeader() { },
      get writable() { return true; },
      write(chunk: any) {
        _data += chunk;
      },
      end(chunk?: any) {
        if (chunk) _data += chunk;
        _writableEnded = true;
      },
      _getData: () => _data,
      _getStatus: () => _status,
    } as any;
  };

  it('should route strict paths according to specific HTTP methods requested', async () => {
    const router = new ApiRouter();
    let getHit = false;
    let postHit = false;

    router.get('/data', async () => {
      getHit = true;
      return true;
    });

    router.post('/data', async () => {
      postHit = true;
      return true;
    });

    const reqPost = createMockReq('POST');
    const resPost = createMockRes();
    const result1 = await router.handleRequest('/data', reqPost, resPost);

    assert.ok(result1);
    assert.ok(!getHit);
    assert.ok(postHit);
  });

  it('should parse URL parameters strictly segregating mandatory vs optional queries natively', async () => {
    const router = new ApiRouter();
    let parameters: any = null;

    router.use('/record/:id/auth/?user', async (req) => {
      parameters = {
        id: req.locals.urlParameters?.get('id', ''),
        user: req.locals.urlParameters?.get('user', '')
      };
      return true; // resolved
    });

    // Test optional omission
    parameters = null;
    await router.handleRequest('/record/44/auth', createMockReq(), createMockRes());
    assert.ok(parameters);
    assert.equal(parameters.id, '44');
    assert.equal(parameters.user, '');

    // Test optional presence
    parameters = null;
    await router.handleRequest('/record/99/auth/admin', createMockReq(), createMockRes());
    assert.ok(parameters);
    assert.equal(parameters.id, '99');
    assert.equal(parameters.user, 'admin');

    // Test missing mandatory parameter fallback (should trigger 404 implicitly)
    parameters = null;
    const res404 = createMockRes();
    await router.handleRequest('/record', createMockReq(), res404);
    assert.equal(parameters, null);
    assert.equal((res404 as any)._getStatus(), 404);
  });

  it('should execute upstream logic explicitly utilizing setFilter interception', async () => {
    const router = new ApiRouter();
    let filterTriggered = false;

    router.setFilter(async (req, res, path) => {
      filterTriggered = true;
      if (path === '/blocked') {
        res.writeHead(403);
        res.end();
        return true;
      }
      return false; // Yield to standard resolution
    });

    router.get('/allowed', async () => {
      return true;
    });

    // Valid Request
    const resAllowed = createMockRes();
    const resultAllowed = await router.handleRequest('/allowed', createMockReq(), resAllowed);
    assert.ok(filterTriggered, 'Filter must invoke unconditionally');
    assert.ok(resultAllowed);
    assert.ok(!resAllowed.writableEnded, 'Nothing blocks write streams artificially here unless handled');

    // Blocked Request
    filterTriggered = false;
    const resBlocked = createMockRes();
    const resultBlocked = await router.handleRequest('/blocked', createMockReq(), resBlocked);
    assert.ok(filterTriggered);
    assert.ok(resultBlocked);
    assert.equal((resBlocked as any)._getStatus(), 403);
  });

  it('should accurately isolate recursively bound nested ApiRouters recursively without parent bleed', async () => {
    const rootRouter = new ApiRouter();
    const nestRouter = new ApiRouter();
    let nestTriggered = false;

    nestRouter.post('/commit', async () => {
      nestTriggered = true;
      return true;
    });

    rootRouter.use('/v1', nestRouter);

    const res = createMockRes();
    await rootRouter.handleRequest('/v1/commit', createMockReq('POST'), res);

    assert.ok(nestTriggered);
  });

  it('should format predictable 500 error shells natively upon handler exceptions', async () => {
    const router = new ApiRouter();

    router.get('/crash', async () => {
      throw new Error('Database Error');
    });

    const res = createMockRes();
    console.log('');
    console.log('--- NOTE: Expecting an ERROR log below from [api-router] testing crash handling ---');
    await router.handleRequest('/crash', createMockReq(), res);

    assert.equal((res as any)._getStatus(), 500);
    const body = (res as any)._getData();
    assert.ok(body.includes('status":"error"'));
    // SECURITY: internal error details must NOT be leaked to the client
    assert.ok(!body.includes('Database Error'), 'Internal error message should not leak to client');
    assert.ok(body.includes('Internal Server Error'));
  });

  it('should format standardized 404 logic when paths resolve to empty constraints natively', async () => {
    const router = new ApiRouter();

    router.get('/exist/:id', async () => true);

    const res = createMockRes();
    // Path matches base logic but exceeds parameter constraints, guaranteeing 'meet = false' and forcing 404 handler
    await router.handleRequest('/exist/1/2/3', createMockReq('GET'), res);

    assert.equal((res as any)._getStatus(), 404);
    assert.ok((res as any)._getData().includes("matches for path"));
  });

  it('should decode encoded route params and reset stale urlParameters on static routes', async () => {
    const router = new ApiRouter();
    let capturedParam: string | undefined;
    let staticParamAfter: string | undefined;

    router.get('/items/:name', async (req) => {
      capturedParam = req.locals.urlParameters.get('name');
      return true;
    });
    router.get('/plain', async (req) => {
      staticParamAfter = req.locals.urlParameters.get('name');
      return true;
    });

    const sharedReq = createMockReq('GET');
    await router.handleRequest('/items/hello%20world%2Ftest', sharedReq, createMockRes());
    assert.equal(capturedParam, 'hello world/test');

    await router.handleRequest('/plain', sharedReq, createMockRes());
    assert.equal(staticParamAfter, undefined);
  });

  it('should execute sub-router setFilter and not overwrite headers when handler throws after headersSent', async () => {
    const parent = new ApiRouter();
    const child = new ApiRouter();
    let childFilterHits = 0;
    let endpointHit = false;

    child.setFilter(async (req, res) => {
      childFilterHits++;
      if (req.headers?.['x-block'] === '1') {
        res.writeHead(403);
        res.end('blocked');
        return true;
      }
      return false;
    });
    child.get('/ping', async (req, res) => {
      endpointHit = true;
      res.writeHead(200);
      res.end('pong');
      return true;
    });
    parent.use('/sub', child);

    const blockedRes = createMockRes();
    await parent.handleRequest('/sub/ping', { method: 'GET', headers: { 'x-block': '1' }, locals: {} } as any, blockedRes);
    assert.equal(childFilterHits, 1);
    assert.equal(endpointHit, false);
    assert.equal((blockedRes as any)._getStatus(), 403);

    const okRes = createMockRes();
    await parent.handleRequest('/sub/ping', createMockReq('GET'), okRes);
    assert.equal(childFilterHits, 2);
    assert.equal(endpointHit, true);
    assert.equal((okRes as any)._getStatus(), 200);

    // Post-headers throw should not reset status to 500 or throw out of handleRequest
    const errRouter = new ApiRouter();
    let statusCode = 200;
    const partialRes: any = {
      headersSent: false,
      writableEnded: false,
      writable: true,
      setHeader() {},
      writeHead(code: number) {
        statusCode = code;
        this.headersSent = true;
      },
      write() {},
      end() {
        this.writableEnded = true;
      },
    };
    errRouter.get('/stream-fail', async (_req, res) => {
      res.writeHead(200);
      throw new Error('late failure');
    });
    const handled = await errRouter.handleRequest('/stream-fail', createMockReq('GET'), partialRes);
    assert.equal(handled, true);
    assert.equal(statusCode, 200);
  });
});
