// Checks of a document: the server refuses what is broken (errors), the designer shows the rest (warnings) before a
// page is published. Without the blocks' schemas (the server) only the structure is checked.

import { check } from './expr';
import { ActionDef, BREAKPOINTS, CmsNode, DOC_KINDS, isExpr, isObject, PageDoc } from './model';
import { checkPath, ID_PATTERN } from './routes';
import type { BlockSchema } from '../blocks/registry';

export interface Problem {
  level: 'error' | 'warning';
  code: string;
  message: string;
  node?: string;
  field?: string;
}

const ACTIONS = new Set(['go', 'back', 'open', 'toast', 'set', 'list', 'lang', 'theme', 'call', 'form.submit', 'form.set', 'form.check', 'form.reset', 'if', 'reload', 'member.logout', 'member.with', 'flow.run', 'csv', 'print']);
const EXPR_PROPS: { [type: string]: string[] } = { FormField: ['readOnly', 'compute'], FormSubmit: ['offWhen'] };
/** a document is at most this long (JSON) */
export const MAX_DOC_LENGTH = 2_000_000;

export const validateDoc = (doc: PageDoc, opts: { schemas?: BlockSchema[]; langs?: string[] } = {}): Problem[] => {
  const out: Problem[] = [];
  const err = (code: string, message: string, node?: string, field?: string) => out.push({ level: 'error', code, message, node, field });
  const warn = (code: string, message: string, node?: string, field?: string) => out.push({ level: 'warning', code, message, node, field });
  if (!isObject(doc)) return [{ level: 'error', code: 'not_a_document', message: 'The document is not an object.' }];
  if (typeof doc.schemaVersion !== 'number') err('no_version', 'schemaVersion is missing.');
  if (typeof doc.id !== 'string' || !ID_PATTERN.test(doc.id)) err('bad_id', `The id "${doc.id}" is not valid.`);
  if (!DOC_KINDS.includes(doc.kind)) err('bad_kind', `The kind "${doc.kind}" is not valid.`);
  if (doc.kind === 'page' && doc.path !== undefined && doc.path !== '') {
    const p = checkPath(doc.path, opts.langs);
    if (p) err(`path_${p}`, `The path "${doc.path}" is not valid (${p}).`);
  }
  if (!isObject(doc.root)) return [...out, { level: 'error', code: 'no_root', message: 'The document has no root node.' }];
  try {
    if (JSON.stringify(doc).length > MAX_DOC_LENGTH) err('too_long', 'The document is too long.');
  } catch {
    err('not_json', 'The document is not JSON.');
  }
  const schemas = new Map((opts.schemas || []).map((s) => [s.type, s]));
  const ids = new Set<string>();
  let h1 = 0;
  const expr = (src: unknown, node: string, field: string) => {
    if (typeof src !== 'string') return;
    const e = check(src);
    if (e) err('bad_expression', `${field}: ${e}`, node, field);
  };
  const values = (v: unknown, node: string, field: string) => {
    if (isExpr(v)) expr(v.$expr, node, field);
    else if (Array.isArray(v)) v.forEach((x) => values(x, node, field));
    else if (isObject(v)) for (const k of Object.keys(v)) values(v[k], node, field);
  };
  // the styles of a node, by width: a name of a style and a plain value (never something that ends a rule of the css)
  const styles = (set: unknown, node: string) => {
    if (!isObject(set)) return err('bad_style', 'style is not an object.', node, 'style');
    for (const [step, style] of Object.entries(set)) {
      if (style === undefined || style === null) continue;
      if ((!(BREAKPOINTS as readonly string[]).includes(step) && step !== 'pressed') || !isObject(style)) return err('bad_style', `style.${step} is not known.`, node, 'style');
      for (const [name, v] of Object.entries(style)) {
        const text = typeof v === 'string' ? v.replace(/\{\{[\s\S]*?\}\}/g, '') : '';
        if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name) || (typeof v !== 'string' && typeof v !== 'number' && v !== undefined && v !== null) || /[{}<]/.test(text)) err('bad_style', `style.${step}.${name.slice(0, 40)} is not a value of a style.`, node, 'style');
      }
    }
  };
  const actions = (list: ActionDef[], node: string, event: string, depth = 0) => {
    if (!Array.isArray(list)) return err('bad_event', `The event ${event} is not a list.`, node);
    for (const a of list) {
      if (!isObject(a) || !ACTIONS.has(a.action)) err('bad_action', `An action of ${event} is not known.`, node);
      else {
        values(a, node, `events.${event}`);
        if (a.action === 'if') {
          if (depth >= 3) err('bad_action', `The conditions of ${event} are too deep (3 at most).`, node);
          else for (const l of [a.then, a.else]) if (l !== undefined) actions(l, node, event, depth + 1);
        }
      }
    }
  };
  const visit = (n: CmsNode, parent: CmsNode | null, slot: string | null, depth: number) => {
    if (depth > 60) return err('too_deep', 'The nodes are nested too deeply.', n.id);
    if (!isObject(n) || typeof n.id !== 'string' || !n.id) return err('bad_node', 'A node has no id.');
    if (ids.has(n.id)) err('duplicate_id', `The id ${n.id} is there twice.`, n.id);
    ids.add(n.id);
    if (typeof n.type !== 'string' || !n.type) return err('bad_node', 'A node has no type.', n.id);
    if (n.type === '$ref' && typeof n.ref !== 'string') err('bad_ref', 'A reference names no global block.', n.id);
    if (n.props) {
      values(n.props, n.id, 'props');
      // props that are an expression as it is
      for (const k of EXPR_PROPS[n.type] || []) if (typeof n.props[k] === 'string' && n.props[k] && !(n.props[k] as string).includes('{{')) expr(n.props[k], n.id, k);
    }
    if (n.when !== undefined && n.when !== '') values(n.when, n.id, 'when');
    if (n.style !== undefined) styles(n.style, n.id);
    if (n.events) for (const e of Object.keys(n.events)) actions(n.events[e], n.id, e);
    const schema = schemas.get(n.type);
    if (schemas.size && n.type !== '$ref') {
      if (!schema) warn('unknown_block', `There is no block ${n.type}.`, n.id);
      else {
        if (schema.parents && parent && !schema.parents.includes(parent.type)) err('bad_parent', `${n.type} must be inside ${schema.parents.join(' or ')}.`, n.id);
        if (parent && slot) {
          const ps = schemas.get(parent.type)?.slots.find((s) => s.name === slot);
          if (ps?.accepts && !ps.accepts.includes(n.type)) err('not_accepted', `${parent.type} takes only ${ps.accepts.join(', ')}.`, n.id);
        }
        if (n.type === 'Heading' && Number(n.props?.level ?? 2) === 1) h1++;
      }
    }
    if (n.slots !== undefined) {
      if (!isObject(n.slots)) return err('bad_slots', 'slots is not an object.', n.id);
      for (const name of Object.keys(n.slots)) {
        const list = n.slots[name];
        if (!Array.isArray(list)) {
          err('bad_slots', `The slot ${name} is not a list.`, n.id);
          continue;
        }
        if (schema && !schema.slots.some((s) => s.name === name) && list.length) err('bad_slot', `${n.type} has no slot ${name}.`, n.id);
        for (const c of list) visit(c, n, name, depth + 1);
      }
    }
  };
  visit(doc.root, null, null, 0);
  if (doc.exposed !== undefined) {
    if (!isObject(doc.exposed)) err('bad_exposed', 'exposed is not an object.');
    else
      for (const [name, x] of Object.entries(doc.exposed)) {
        if (!isObject(x) || typeof x.node !== 'string' || typeof x.prop !== 'string') err('bad_exposed', `exposed.${name} is not valid.`);
        else if (!ids.has(x.node)) warn('exposed_gone', `"${name}" (that pages may change) is of a block that is not there any more.`);
      }
  }
  if (doc.adminMenu !== undefined) {
    const m = doc.adminMenu;
    if (doc.kind !== 'page') err('bad_admin_menu', 'Only a page may be in the admin menu.');
    else if (!isObject(m)) err('bad_admin_menu', 'adminMenu is not an object.');
    else if (m.order !== undefined && typeof m.order !== 'number') err('bad_admin_menu', 'adminMenu.order: a number.');
    else if (!doc.path) warn('admin_menu_no_path', 'A page in the admin menu needs an address.');
  }
  if (doc.kind === 'page' && h1 > 1) warn('many_h1', 'More than one H1 heading: a page has one main title.');
  return out;
};

export const errorsOf = (problems: Problem[]) => problems.filter((p) => p.level === 'error');
