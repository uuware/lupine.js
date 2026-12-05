import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateComponent } from './evaluate-component';
import { createEffect, flush, getOwner } from 'lupine.core';

describe('evaluateComponent', () => {
  it('evaluates a synchronous component', async () => {
    const result = await evaluateComponent((props: { text: string }) => ({ type: 'div', props: { children: [props.text] } }), { text: 'Sync' });
    assert.deepEqual(result, { type: 'div', props: { children: ['Sync'] } });
  });

  it('evaluates an async component', async () => {
    const result = await evaluateComponent(async (props: { text: string }) => {
      await new Promise((r) => setTimeout(r, 1));
      return { type: 'span', props: { children: [props.text] } };
    }, { text: 'Async' });
    assert.deepEqual(result, { type: 'span', props: { children: ['Async'] } });
  });

  it('gives the component a scope of its own, also if it throws', async () => {
    let inside: any = null;
    await evaluateComponent(() => ((inside = getOwner()), null), {});
    assert.ok(inside);
    assert.equal(getOwner(), null);
    await assert.rejects(() => evaluateComponent(() => { throw new Error('sync boom'); }, {}), /sync boom/);
    assert.equal(getOwner(), null);
  });

  it('does not run effects of a component that is not in a page (SSR)', async () => {
    let runs = 0;
    const result = await evaluateComponent(() => {
      createEffect(() => void runs++);
      return { type: 'p', props: {} };
    }, {});
    flush();
    assert.equal(runs, 0);
    assert.deepEqual(result, { type: 'p', props: {} });
  });

  it('keeps the ref of the component as it is', async () => {
    const ref = { onLoad: async () => {} };
    const onLoad = ref.onLoad;
    const result = await evaluateComponent(() => ({ type: 'div', props: { ref } }), {});
    assert.equal(result.props.ref, ref);
    assert.equal(ref.onLoad, onLoad);
  });
});
