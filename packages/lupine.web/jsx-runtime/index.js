// the mark of a vnode (VNODE of lupine.core/render): data of a server's answer in JSX is not an element
const VNODE = Symbol.for('lupine.vnode');

/**
 * JSX.Element factory used by Typescript's JSX transform
 * @param type
 * @param props
 */
function jsx(type, props) {
  return { $$typeof: VNODE, type, props };
}

function Fragment(props) {
  return { $$typeof: VNODE, type: 'Fragment', props };
}

export { jsx as jsx, jsx as jsxs, jsx as jsxDEV, Fragment };
