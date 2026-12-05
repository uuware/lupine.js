import test from 'node:test';
import assert from 'node:assert';
import cluster from 'node:cluster';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { appStorage } from './app-shared-storage';
import { StorageMessageFromSubProcess } from '../models';

test('AppSharedStorage - IPC Concurrency & Async Callbacks', async (t) => {
  const originalIsPrimary = cluster.isPrimary;
  const originalProcessSend = process.send;
  const originalWorkers = cluster.workers;
  
  // Storage to capture mock IPC calls
  const mockPrimaryMemory: Record<string, string> = {
    'key-1': 'val1',
    'WEB.key-2': 'web-val2',
    'key-3': 'val3',
  };

  await t.test('Worker concurrent async get() resolution', async () => {
    // 1. Mock as WORKER
    (cluster as any).isPrimary = false;
    (cluster as any).worker = { id: 99 };
    
    let sentToPrimary: StorageMessageFromSubProcess[] = [];
    
    // Mock process.send (Worker sending message to Primary)
    process.send = (msg: any) => {
      sentToPrimary.push(msg);
      return true;
    };

    // 2. Trigger concurrent async gets from the pseudo-worker
    // These promises will block and wait for uniqueKey routing!
    const promise1 = appStorage.get('test_app', 'key-1');
    const promise2 = appStorage.getWithPrefix('test_app', 'WEB.'); // Using getWithPrefix!
    const promise3 = appStorage.get('test_app', 'key-3');

    // 3. Verify that 3 separate IPC requests were queued out to the Primary
    assert.strictEqual(sentToPrimary.length, 3);
    assert.strictEqual(sentToPrimary[0].action, 'get');
    assert.strictEqual(sentToPrimary[1].action, 'getWithPrefix');
    
    // 4. Simulate Primary processing the queue with intentional ASYNC LAG & OUT-OF-ORDER responses
    const respondFromFakePrimary = async (msg: StorageMessageFromSubProcess, delayMs: number) => {
      setTimeout(() => {
        let responseValue: any;
        if (msg.action === 'getWithPrefix') {
          // If expecting prefix, primary physically searches and returns a stringified JSON
          const matchedPairs: any = {};
          for (let k in mockPrimaryMemory) {
            if (k.startsWith(msg.key)) matchedPairs[k] = mockPrimaryMemory[k];
          }
          responseValue = JSON.stringify(matchedPairs);
        } else {
          // Normal get returns single value directly
          responseValue = mockPrimaryMemory[msg.key];
        }

        const returnMsg: StorageMessageFromSubProcess = {
          ...msg,
          value: responseValue
        };
        (appStorage as any).messageFromPrimaryProcess(returnMsg);
      }, delayMs);
    };

    // Simulate returning them out of order
    respondFromFakePrimary(sentToPrimary[0], 50);  // key-1 resolves in 50ms
    respondFromFakePrimary(sentToPrimary[2], 10);  // key-3 resolves fast! 10ms
    respondFromFakePrimary(sentToPrimary[1], 100); // WEB. resolves slow! 100ms

    // 5. Await all pseudo-worker requests.
    // If the uniqueHandles mix up data, or if handleMap overwrites concurrent keys, this will fail!
    const results = await Promise.all([promise1, promise2, promise3]);
    
    assert.strictEqual(results[0], 'val1');
    assert.deepStrictEqual(results[1], { 'WEB.key-2': 'web-val2' });
    assert.strictEqual(results[2], 'val3');
  });

  await t.test('Worker async set() and setWeb() dispatch correctly without hanging', async () => {
    let sentToPrimary: StorageMessageFromSubProcess[] = [];
    process.send = (msg: any) => {
      sentToPrimary.push(msg);
      return true;
    };

    appStorage.set('test_app', 'key-4', 'val4');
    appStorage.setWeb('test_app', 'key-5', 'web-val5');

    assert.strictEqual(sentToPrimary.length, 2);
    
    assert.strictEqual(sentToPrimary[0].action, 'set');
    assert.strictEqual(sentToPrimary[0].appName, 'test_app');
    assert.strictEqual(sentToPrimary[0].key, 'key-4');
    assert.strictEqual(sentToPrimary[0].value, 'val4');

    assert.strictEqual(sentToPrimary[1].action, 'set');
    assert.strictEqual(sentToPrimary[1].key, 'WEB.key-5'); // Ensure setWeb prepends WEB.
    assert.strictEqual(sentToPrimary[1].value, 'web-val5');
  });

  await t.test('Primary file load/save with Mutex concurrency', async () => {
    // 1. Ensure we are in Primary mode for Direct Disk IO testing
    (cluster as any).isPrimary = true;
    
    // 2. Setup a clean Temporary Path
    const tempDirPrefix = path.join(os.tmpdir(), 'lupine-app-storage-test-');
    const tempDir = await fs.mkdtemp(tempDirPrefix);
    const mockAppName = 'demo_mutex_app';

    try {
      // 3. Test Load
      // Pre-create the resources/config_default.json to prevent the logger from screaming ERROR for ENOENT during the test
      const resDir = path.join(tempDir, 'resources');
      await fs.mkdir(resDir, { recursive: true });
      await fs.writeFile(path.join(resDir, 'config_default.json'), '{}', 'utf8');

      await appStorage.load(mockAppName, tempDir);
      
      // Inject some dirty data that needs to be saved
      appStorage.set(mockAppName, 'target-1', { safe: true });
      appStorage.set(mockAppName, 'target-2', 'racing test');
      
      // 4. Test Concurrent Mutex Save Racing!
      // We trigger 10 rapid concurrent save requests.
      // If `saveLocks` mutex queue fails, fs.rename / fs.writeFile will collide 
      // on 'config.json.tmp' throwing EBUSY or collapsing the file bytes.
      const savePromises: Promise<void>[] = [];
      for (let i = 0; i < 10; i++) {
        savePromises.push(appStorage.save(mockAppName));
      }
      
      // If the mutex works, they resolve peacefully entirely sequentially
      await Promise.all(savePromises);

      // 5. Verify the generated integrity
      const finalConfigPath = path.join(tempDir, 'config.json');
      const savedStat = await fs.stat(finalConfigPath);
      assert.ok(savedStat.size > 0, 'Config file should have actual bytes written.');

      const fileContent = await fs.readFile(finalConfigPath, 'utf8');
      const parsed = JSON.parse(fileContent);

      assert.deepStrictEqual(parsed['target-1'], { safe: true });
      assert.strictEqual(parsed['target-2'], 'racing test');

    } finally {
      // Cleanup Temp Directory
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  await t.test('Worker global save() awaits primary saveDone IPC ack and primary saves cleared empty config', async () => {
    (cluster as any).isPrimary = false;
    (cluster as any).worker = { id: 99 };

    const sent: StorageMessageFromSubProcess[] = [];
    process.send = (msg: any) => {
      sent.push(msg);
      if (msg.action === 'save') {
        setTimeout(() => {
          (appStorage as any).messageFromPrimaryProcess({ ...msg, action: 'saveDone' });
        }, 5);
      }
      return true;
    };

    await appStorage.save();
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].action, 'save');
    assert.strictEqual(sent[0].appName, '');
    assert.ok(sent[0].uniqueKey && sent[0].uniqueKey.startsWith('save:'));

    // Now test primary saving when all keys are deleted (size() === 0, Dirty === true)
    (cluster as any).isPrimary = true;
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lupine-app-storage-empty-'));
    try {
      const appName = 'cleared_empty_app';
      await fs.writeFile(path.join(tempDir, 'config.json'), JSON.stringify({ key1: 'v1' }), 'utf8');
      await appStorage.load(appName, tempDir);
      appStorage.set(appName, 'key1', undefined);
      await appStorage.save(appName);

      const saved = JSON.parse(await fs.readFile(path.join(tempDir, 'config.json'), 'utf8'));
      assert.deepStrictEqual(saved, {});
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  await t.test('Temporary values: expire, removed, limited, never saved', async () => {
    (cluster as any).isPrimary = true;
    const app = 'temp_app';
    assert.strictEqual(await appStorage.getTemp(app, 'none'), undefined);
    appStorage.setTemp(app, 'a', 'one');
    appStorage.setTemp(app, 'short', 'two', 0.05);
    assert.strictEqual(await appStorage.getTemp(app, 'a'), 'one');
    assert.strictEqual(await appStorage.getTemp(app, 'short'), 'two');
    assert.strictEqual(await appStorage.getTemp('other_app', 'a'), undefined);
    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(await appStorage.getTemp(app, 'short'), undefined, 'expired');
    appStorage.setTemp(app, 'a', undefined);
    assert.strictEqual(await appStorage.getTemp(app, 'a'), undefined, 'removed');

    // the hourly cleaning
    appStorage.setTemp(app, 'b', 'x', 10);
    (appStorage as any).cleanTemp(Date.now() + 11 * 1000);
    assert.strictEqual((appStorage as any).tempMap.has(app), false);

    // at most TEMP_MAX_ENTRIES: the oldest written go
    process.env.TEMP_MAX_ENTRIES = '3';
    for (const k of ['k1', 'k2', 'k3']) appStorage.setTemp(app, k, k);
    appStorage.setTemp(app, 'k1', 'again'); // written again: the newest
    appStorage.setTemp(app, 'k4', 'k4');
    delete process.env.TEMP_MAX_ENTRIES;
    assert.deepStrictEqual(
      await Promise.all(['k1', 'k2', 'k3', 'k4'].map((k) => appStorage.getTemp(app, k))),
      ['again', undefined, 'k3', 'k4']
    );
    assert.strictEqual(await appStorage.get(app, 'k1'), '', 'not in the saved storage');
    assert.deepStrictEqual(await appStorage.getTempWithPrefix(app, 'k'), { k3: 'k3', k1: 'again', k4: 'k4' }, 'the oldest first');
    assert.deepStrictEqual(await appStorage.getTempWithPrefix(app, 'none'), {});

    // a worker asks the primary
    (cluster as any).isPrimary = false;
    const sent: StorageMessageFromSubProcess[] = [];
    process.send = (msg: any) => (sent.push(msg), true);
    appStorage.setTemp(app, 'w', 'from worker', 60);
    const pending = appStorage.getTemp(app, 'w');
    assert.deepStrictEqual([sent[0].action, sent[0].ttl, sent[1].action], ['setTemp', 60, 'getTemp']);
    (appStorage as any).messageFromPrimaryProcess({ ...sent[1] }); // no value: none
    assert.strictEqual(await pending, undefined);
  });

  // Restore environment safely
  (cluster as any).isPrimary = originalIsPrimary;
  process.send = originalProcessSend;
  (cluster as any).workers = originalWorkers;
});
