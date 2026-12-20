import { describe, it, afterEach } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { apiCache } from './api-cache';
import { asyncLocalStorage } from './async-storage';
import { defineHealthCheck, healthGate } from './health';

const fakeRes = () => {
  const out: { status?: number; headers?: any; body: string } = { body: '' };
  const res: any = {
    headersSent: false,
    writeHead(status: number, headers: any) {
      out.status = status;
      out.headers = headers;
      this.headersSent = true;
    },
    end(chunk?: any) {
      if (chunk) out.body += chunk.toString();
    },
  };
  return { res, out };
};

const call = async (url: string, method = 'GET', query = '') => {
  const req: any = { method, url, headers: {}, locals: { query: new URLSearchParams(query) } };
  const { res, out } = fakeRes();
  const handled = await asyncLocalStorage.run(
    { uuid: 'u', appName: 'health-app', lang: 'en', hostPath: {} as any, locals: req.locals, req },
    () => healthGate(url, req, res)
  );
  return { handled, ...out, json: out.body ? JSON.parse(out.body) : undefined };
};

describe('/api/health', () => {
  const prevDb = apiCache.get(apiCache.KEYS.DB);
  const prevApp = apiCache.get(apiCache.KEYS.APP_DATA);
  afterEach(() => {
    apiCache.set(apiCache.KEYS.DB, prevDb);
    apiCache.set(apiCache.KEYS.APP_DATA, prevApp);
    defineHealthCheck('queue');
  });

  it('passes other urls', async () => {
    assert.equal((await call('/api/healthy')).handled, false);
    assert.equal((await call('/api/x/health')).handled, false);
  });

  it('answers ok with a working database, never cached', async () => {
    apiCache.set(apiCache.KEYS.DB, { select: async () => [{ ok: 1 }] } as any);
    const r = await call('/api/health');
    assert.equal(r.handled, true);
    assert.equal(r.status, 200);
    assert.equal(r.headers['Cache-Control'], 'no-store');
    assert.equal(r.json.status, 'ok');
    assert.equal(r.json.app, 'health-app');
    assert.equal(r.json.checks.db, 'ok');
    assert.equal(typeof r.json.uptime, 'number');
  });

  it('answers 503 when the database fails, without its error', async () => {
    apiCache.set(apiCache.KEYS.DB, {
      select: async () => {
        throw new Error('connect ECONNREFUSED 10.0.0.5:3306');
      },
    } as any);
    const r = await call('/api/health');
    assert.equal(r.status, 503);
    assert.equal(r.json.status, 'error');
    assert.equal(r.json.checks.db, 'error');
    assert.ok(!r.body.includes('10.0.0.5'));
  });

  it('a configured database that did not open is an error', async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: '', dbConfig: { type: 'sqlite' } } as any);
    const r = await call('/api/health');
    assert.equal(r.status, 503);
    assert.equal(r.json.checks.db, 'error');
  });

  it('HEAD has no body; POST is refused', async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    const head = await call('/api/health', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal((await call('/api/health', 'POST')).status, 405);
  });

  it('runs the app checks and the deep disk check', async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'health-'));
    try {
      apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
      defineHealthCheck('queue', () => 'stuck');
      let r = await call('/api/health', 'GET', 'deep=1');
      assert.equal(r.status, 503);
      assert.deepEqual(r.json.checks, { disk: 'ok', queue: 'stuck' });
      defineHealthCheck('queue', async () => true);
      r = await call('/api/health');
      assert.equal(r.status, 200);
      assert.deepEqual(r.json.checks, { queue: 'ok' });
      assert.deepEqual(fs.readdirSync(dir), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
