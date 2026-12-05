import { EventHandler, Host } from './host';

/** An in-memory host that records every call. */
export interface TestNode {
  id: number;
  type: string;
  props: { [name: string]: any };
  style: { [name: string]: any };
  events: { [name: string]: EventHandler };
  children: TestNode[];
  parent: TestNode | null;
}

export const createTestHost = () => {
  let nextId = 1;
  let calls: string[] = [];
  const make = (type: string): TestNode => ({
    id: nextId++, type, props: {}, style: {}, events: {}, children: [], parent: null,
  });
  const detach = (child: TestNode) => {
    if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1);
    child.parent = null;
  };
  const host: Host<TestNode> = {
    createNode: (type) => (calls.push(`create ${type}`), make(type)),
    setProp: (n, name, v) => void (calls.push(`prop ${name}=${v}`), (n.props[name] = v)),
    setStyle: (n, name, v) => void (calls.push(`style ${name}=${v}`), (n.style[name] = v)),
    setEvent: (n, name, fn) => void (calls.push(`event ${name}`), (n.events[name] = fn)),
    insert: (parent, child, before) => {
      calls.push(child.parent ? 'move' : 'insert');
      detach(child);
      const at = before ? parent.children.indexOf(before) : parent.children.length;
      if (at < 0) throw new Error('insert: "before" is not a child of this parent');
      parent.children.splice(at, 0, child);
      child.parent = parent;
    },
    remove: (parent, child) => {
      calls.push('remove');
      if (child.parent !== parent) throw new Error('remove: wrong parent');
      detach(child);
    },
    release: () => void calls.push('release'),
  };
  const toText = (n: TestNode): string =>
    n.type === 'text' ? n.props.text : `${n.type}(${n.children.map(toText).join(' ')})`;
  return {
    host,
    root: make('root'),
    toText,
    /** The calls since the last take() */
    take: () => {
      const result = calls;
      calls = [];
      return result;
    },
  };
};
