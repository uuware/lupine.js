import { isFrontEnd } from '../lib/is-frontend';
import { createDeferredOwner, disposeOwner, onCleanup, onMount, Owner, ownerInUse, releaseEffects, runWithOwner } from 'lupine.core';

/**
 * Run a router handler (or a component), which may be async.
 *
 * createEffect / createMemo / onCleanup called before its first await belong to what it returns: effects start when
 * that is in the page, and everything is disposed when it is removed.
 */
export const evaluateComponent = async (fn: (props: any) => any, props: any): Promise<any> => {
  const owner = createDeferredOwner();
  const result = await runWithOwner(owner, () => fn.call(null, props));
  return ownerInUse(owner) && isFrontEnd() ? attachOwner(result, owner) : result;
};

const Owned = (props: { owner: Owner; children: any }) => {
  onCleanup(() => disposeOwner(props.owner));
  onMount(() => releaseEffects(props.owner));
  return props.children;
};

/** Tie the effects and cleanups of an owner to a vnode: they live while it is in the page. */
export const attachOwner = (node: any, owner: Owner) => ({ type: Owned, props: { owner, children: node } });
