// The outbox (S16): writes kept on the device without a connection, sent in their order when there is one; what the
// server refuses then leaves it with its message; nothing goes twice.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { flushOutbox, outbox, queueWrite, setOutboxSender } from './outbox';
import { localState, setLocal } from './local';

describe('outbox', () => {
  it('keeps, sends in order, stops without a connection, drops what is refused', async () => {
    setLocal('outbox', null);
    setLocal('outboxFailed', null);
    const a = queueWrite({ c: 'entry', data: { title: 'Coffee', amount: 3.5 } });
    queueWrite({ c: 'entry', data: { title: 'Bus', amount: 2 } });
    queueWrite({ flow: 'add_entry', data: { note: 'Bad', amount: -1 } });
    assert.equal(outbox().length, 3);
    assert.equal(a.title, 'Coffee');
    assert.ok(Array.isArray(localState().outbox), 'in local.outbox for the pages');

    const seen: string[] = [];
    let online = false;
    let reloaded = 0;
    setOutboxSender(async (item) => {
      seen.push(String(item.data.title ?? item.data.note));
      if (!online) return { status: 'error', code: 'offline' };
      return item.flow ? { status: 'error', code: 'invalid', message: 'amount: too small' } : { status: 'ok' };
    }, () => reloaded++);
    assert.equal(await flushOutbox(), 0);
    assert.deepEqual(seen, ['Coffee'], 'stops at the first without a connection');
    assert.equal(outbox().length, 3);

    online = true;
    seen.length = 0;
    assert.equal(await flushOutbox(), 2);
    assert.deepEqual(seen, ['Coffee', 'Bus', 'Bad']);
    assert.equal(outbox().length, 0);
    assert.equal(reloaded, 1, 'the pages again once');
    const failed = localState().outboxFailed as any[];
    assert.equal(failed.length, 1);
    assert.equal(failed[0].error, 'amount: too small');
    // nothing twice: two flushes at once send each once
    queueWrite({ c: 'entry', data: { title: 'Tea' } });
    seen.length = 0;
    await Promise.all([flushOutbox(), flushOutbox()]);
    assert.deepEqual(seen, ['Tea']);
  });
});
