/** @jsxImportSource lupine.web */
// What a block does when it is pressed (its events): a list of actions, one after another. Go to a page, go back, open
// an address, a message, set a value of the page's state, switch the language, call a function of the app.

import { createMemo } from 'lupine.web';
import type { ActionDef, Value } from '../shared/model';
import { labelOf } from '../blocks/registry';
import { ds, formCollectionAround, node, updateNode } from './store';
import { FieldEditor, FlowSelect, LinkInput } from './fields';
import { designerLang, editText, Row, T } from './ui';

const ACTIONS: { action: ActionDef['action']; label: () => string; make: () => ActionDef }[] = [
  { action: 'go', label: () => T('events.goToAPage', 'Go to a page'), make: () => ({ action: 'go', to: '/' }) },
  { action: 'back', label: () => T('events.goBack', 'Go back'), make: () => ({ action: 'back' }) },
  { action: 'open', label: () => T('events.openAnAddress', 'Open an address'), make: () => ({ action: 'open', url: 'https://' }) },
  { action: 'toast', label: () => T('events.showAMessage', 'Show a message'), make: () => ({ action: 'toast', text: '', kind: 'info' }) },
  { action: 'set', label: () => T('events.setAValueOf', 'Set a value of the page'), make: () => ({ action: 'set', name: 'count', value: { $expr: 'state.count + 1' } }) },
  { action: 'list', label: () => T('events.changeAList', 'Change a list (a cart, things picked)'), make: () => ({ action: 'list', name: 'local.cart', op: 'add', item: { $expr: '{ id: item.id, qty: 1 }' }, key: ['id'], sum: 'qty' }) },
  { action: 'lang', label: () => T('events.switchTheLanguage', 'Switch the language'), make: () => ({ action: 'lang', lang: 'en' }) },
  { action: 'theme', label: () => T('events.switchTheColors', 'Switch the colors (light, dark)'), make: () => ({ action: 'theme', theme: 'toggle' }) },
  { action: 'call', label: () => T('events.callTheAppS', "Call the app's function"), make: () => ({ action: 'call', name: '' }) },
  { action: 'form.submit', label: () => T('events.sendTheFormIt', 'Send the form it is in'), make: () => ({ action: 'form.submit' }) },
  { action: 'if', label: () => T('events.if', 'If … (otherwise …)'), make: () => ({ action: 'if', cond: { $expr: '' }, then: [] }) },
  { action: 'form.set', label: () => T('events.formSet', 'Set a field of the form'), make: () => ({ action: 'form.set', field: '', value: '' }) },
  { action: 'form.check', label: () => T('events.formCheck', 'Check the form (without sending it)'), make: () => ({ action: 'form.check' }) },
  { action: 'form.reset', label: () => T('events.formReset', 'Empty the form'), make: () => ({ action: 'form.reset' }) },
  { action: 'reload', label: () => T('events.loadTheDataOf', 'Load the data of the page again'), make: () => ({ action: 'reload' }) },
  { action: 'flow.run', label: () => T('events.runAFlowOn', 'Run a flow (on the server)'), make: () => ({ action: 'flow.run', flow: '' }) },
  { action: 'member.logout', label: () => T('events.signTheMemberOut', 'Sign the member out'), make: () => ({ action: 'member.logout' }) },
  { action: 'member.with', label: () => T('events.signInWith', 'Sign in with Apple, Google, WeChat …'), make: () => ({ action: 'member.with', provider: 'apple' }) },
  { action: 'print', label: () => T('events.print', 'Print the page'), make: () => ({ action: 'print' }) },
  { action: 'csv', label: () => T('events.csv', 'Download records (CSV)'), make: () => ({ action: 'csv', collection: ds.collections()[0]?.name || '' }) },
];

const EVENT_LABELS: { [e: string]: () => string } = {
  press: () => T('events.whenPressed', 'When pressed'),
  change: () => T('events.whenChanged', 'When changed'),
  blur: () => T('events.whenLeft', 'When it is left'),
  submit: () => T('events.whenSubmitted', 'When submitted'),
  load: () => T('events.whenShown', 'When shown'),
  success: () => T('events.whenItWasSaved', 'When it was saved (record: the record)'),
  error: () => T('events.whenItFailedError', 'When it failed (error.message)'),
};

/** a list of actions somewhere in the events of a node: of an event, or inside an if */
interface ActionList {
  /** what its editors are known by (undo: one change for a field typed in) */
  key: string;
  get: () => ActionDef[];
  set: (fn: (list: ActionDef[]) => ActionDef[], merge?: string) => void;
}
const eventList = (id: string, event: string): ActionList => ({
  key: `${id}:${event}`,
  get: () => node(id)?.events?.[event] || [],
  set: (fn, merge) =>
    updateNode(id, (n) => {
      const events = { ...(n.events || {}) };
      const list = fn([...(events[event] || [])]);
      if (list.length) events[event] = list;
      else delete events[event];
      return { ...n, events: Object.keys(events).length ? events : undefined };
    }, merge),
});
/** the actions of an if in a list: when it is true (then), otherwise (else) */
const insideList = (of: ActionList, index: number, side: 'then' | 'else'): ActionList => ({
  key: `${of.key}:${index}:${side}`,
  get: () => ((of.get()[index] as any)?.[side] as ActionDef[]) || [],
  set: (fn, merge) =>
    of.set((list) => {
      const a: any = { ...list[index] };
      const next = fn([...(a[side] || [])]);
      if (next.length || side === 'then') a[side] = next;
      else delete a[side];
      list[index] = a;
      return list;
    }, merge),
});

const ActionEditor = (p: { id: string; event: string; list: ActionList; index: number; depth: number }) => {
  const a = () => p.list.get()[p.index];
  const set = (key: string, v: unknown) =>
    p.list.set((list) => {
      const next: any = { ...list[p.index] };
      if (v === undefined) delete next[key];
      else next[key] = v;
      list[p.index] = next;
      return list;
    }, `action:${p.list.key}:${p.index}:${key}`);
  const kind = a()?.action;
  // what the event gives: the record that was saved, the error
  const eventNames = () => {
    if (p.event === 'error') return ['error.message', 'error.code'];
    const c = formCollectionAround(p.id);
    if (p.event === 'change' || p.event === 'blur') return ['value', ...(c?.fields || []).map((f) => `form.values.${f.name}`)];
    if (p.event !== 'success') return [];
    return ['record.id', ...(c?.fields || []).map((f) => `record.${f.name}`)];
  };
  const field = (name: string, type: 'text' | 'link' | 'expr' | 'select', label: string, options?: { value: string; label: string }[]) => (
    <Row label={label}>
      <FieldEditor field={{ name, type, label, options, bindable: type !== 'select' }} value={() => (a() as any)?.[name] as Value | undefined} onChange={(v) => set(name, type === 'expr' && typeof v === 'string' ? { $expr: v } : v)} names={eventNames} />
    </Row>
  );
  const move = (d: number) =>
    p.list.set((list) => {
      const to = p.index + d;
      if (to < 0 || to >= list.length) return list;
      [list[p.index], list[to]] = [list[to], list[p.index]];
      return list;
    });
  return (
    <div class='cms-action'>
      <div class='cms-action-head'>
        <span>{p.index + 1}.</span>
        <span style='flex:1'>{ACTIONS.find((x) => x.action === kind)?.label() || kind}</span>
        <button class='cms-btn small' title={T('events.up', 'Up')} onClick={() => move(-1)}>↑</button>
        <button class='cms-btn small' title={T('events.down', 'Down')} onClick={() => move(1)}>↓</button>
        <button class='cms-btn small' title={T('events.remove', 'Remove')} onClick={() => p.list.set((list) => list.filter((_, i) => i !== p.index))}>×</button>
      </div>
      {kind === 'go' ? (
        <>
          <Row label={T('events.page', 'Page')} hint={T('events.anchorHint', '#anchor: to a block of this page (its anchor); /page#anchor: of another page')}>
            <LinkInput value={() => (typeof (a() as any)?.to === 'string' ? (a() as any).to : '')} onChange={(v) => set('to', v)} />
          </Row>
          <Row label={T('events.replace', 'Replace')}>
            <input type='checkbox' checked={() => !!(a() as any)?.replace} onChange={(e: any) => set('replace', e.target.checked || undefined)} />
          </Row>
        </>
      ) : kind === 'if' ? (
        <>
          {field('cond', 'expr', T('events.condition', 'Condition'))}
          <div class='cms-hint' style='padding:4px 10px'>{T('events.then', 'When it is true')}</div>
          <div style='padding-left:12px'><ActionsEditor id={p.id} event={p.event} list={insideList(p.list, p.index, 'then')} depth={p.depth + 1} /></div>
          <div class='cms-hint' style='padding:4px 10px'>{T('events.otherwise', 'Otherwise')}</div>
          <div style='padding-left:12px'><ActionsEditor id={p.id} event={p.event} list={insideList(p.list, p.index, 'else')} depth={p.depth + 1} /></div>
        </>
      ) : kind === 'form.set' ? (
        <>
          {field('field', 'select', T('events.field', 'Field'), [{ value: '', label: '—' }, ...(formCollectionAround(p.id)?.fields || []).map((f) => ({ value: f.name, label: labelOf(f.label as any, designerLang()) || f.name }))])}
          <Row label={T('events.value', 'Value')} hint={T('events.formSetHint', "An expression: form.values.qty * 2. It doesn't start the field's own change event")}>
            <FieldEditor field={{ name: 'value', type: 'text', label: 'value', bindable: true }} value={() => (a() as any)?.value} onChange={(v) => set('value', v ?? '')} names={eventNames} />
          </Row>
        </>
      ) : kind === 'form.check' ? (
        <>
          <Row label={T('events.fields', 'Fields')} hint={T('events.formCheckHint', 'name, email (a step of a long form); empty: all. The next actions run only when they are right')}>
            <input class='cms-input cms-code' value={() => (a() as any)?.fields || ''} onInput={(e: any) => set('fields', e.target.value.trim() || undefined)} />
          </Row>
          <Row label={T('events.alsoOnServer', 'Also on the server')} hint={T('events.alsoOnServerHint', 'What only the server knows (a name that is taken); nothing is saved')}>
            <input type='checkbox' checked={() => !!(a() as any)?.server} onChange={(e: any) => set('server', e.target.checked || undefined)} />
          </Row>
        </>
      ) : kind === 'open' ? (
        field('url', 'link', T('events.address', 'Address'))
      ) : kind === 'toast' ? (
        <>
          {field('text', 'text', T('events.text', 'Text'))}
          {field('kind', 'select', T('events.kind', 'Kind'), [{ value: 'info', label: T('events.info', 'Info') }, { value: 'success', label: T('events.success', 'Success') }, { value: 'error', label: T('events.error', 'Error') }])}
        </>
      ) : kind === 'set' ? (
        <>
          <Row label={T('events.name', 'Name')} hint={T('events.nameHint', 'count (state.count of the page), or local.size: kept on the device for every page')}>
            <input class='cms-input cms-code' value={() => (a() as any)?.name || ''} onInput={(e: any) => set('name', e.target.value)} />
          </Row>
          <Row label={T('events.value', 'Value')} hint={T('events.anExpressionStateCount', 'An expression: state.count + 1')}>
            <FieldEditor field={{ name: 'value', type: 'text', label: 'value', bindable: true }} value={() => (a() as any)?.value} onChange={(v) => set('value', v)} names={eventNames} />
          </Row>
        </>
      ) : kind === 'list' ? (
        <>
          <Row label={T('events.list', 'List')} hint={T('events.listHint', 'local.cart (kept on the device), or picked (state of the page)')}>
            <input class='cms-input cms-code' value={() => (a() as any)?.name || ''} onInput={(e: any) => set('name', e.target.value.trim())} />
          </Row>
          {field('op', 'select', T('events.listOp', 'What'), [
            { value: 'add', label: T('events.listAdd', 'Add (the same one adds up)') },
            { value: 'toggle', label: T('events.listToggle', 'Add or take out') },
            { value: 'update', label: T('events.listUpdate', 'Change one') },
            { value: 'remove', label: T('events.listRemove', 'Remove one') },
            { value: 'clear', label: T('events.listClear', 'Empty it') },
          ])}
          <Row label={T('events.item', 'Item')} hint={T('events.itemHint', "An expression: { id: item.id, qty: 1 }; update: the values that change")}>
            <FieldEditor field={{ name: 'item', type: 'text', label: 'item', bindable: true }} value={() => (a() as any)?.item} onChange={(v) => set('item', v)} names={eventNames} />
          </Row>
          <Row label={T('events.sameBy', 'The same by')} hint={T('events.sameByHint', 'Fields that make two items the same: id, options')}>
            <input class='cms-input cms-code' value={() => ((a() as any)?.key || []).join(', ')} onInput={(e: any) => {
              const k = String(e.target.value).split(',').map((x: string) => x.trim()).filter(Boolean);
              set('key', k.length ? k : undefined);
            }} />
          </Row>
          <Row label={T('events.addsUp', 'Adds up')} hint={T('events.addsUpHint', 'The field that adds up when the same item is added (qty); 0 or less: taken out')}>
            <input class='cms-input cms-code' value={() => (a() as any)?.sum || ''} onInput={(e: any) => set('sum', e.target.value.trim() || undefined)} />
          </Row>
          {field('index', 'expr', T('events.index', 'Or by its place'))}
        </>
      ) : kind === 'theme' ? (
        field('theme', 'select', T('events.colors', 'Colors'), [
          { value: 'toggle', label: T('events.lightDarkToggle', 'Light ⇄ dark') },
          { value: 'light', label: T('events.light', 'Light') },
          { value: 'dark', label: T('events.dark', 'Dark') },
          { value: 'system', label: T('events.asTheDevice', 'As the device') },
        ])
      ) : kind === 'member.with' ? (
        field('provider', 'select', T('events.signInWithWhat', 'With'), [
          { value: 'apple', label: 'Apple' },
          { value: 'google', label: 'Google' },
          { value: 'wechat', label: T('events.wechatApp', 'WeChat (the app)') },
          { value: 'weapp', label: T('events.weapp', 'WeChat mini program') },
          { value: 'douyin', label: T('events.douyin', 'Douyin mini program') },
        ])
      ) : kind === 'lang' ? (
        field('lang', 'select', T('events.language', 'Language'), ds.site().langs.map((l) => ({ value: l, label: ds.site().langNames?.[l] || l })))
      ) : kind === 'flow.run' ? (
        <>
          <Row label={T('events.flow', 'Flow')} hint={T('events.theNextActionsRun', 'The next actions run only when it went right')}>
            <FlowSelect value={() => String((a() as any)?.flow || '')} onChange={(v) => set('flow', v || '')} only={['manual']} />
          </Row>
          <Row label={T('events.input', 'Input')} hint={T('events.jsonValuesMayUse', 'JSON; values may use {{ }}: {"id": "{{item.id}}"}')}>
            <button class='cms-btn' onClick={() => editText({
              title: T('events.inputJson', 'Input (JSON)'), json: true, value: JSON.stringify((a() as any)?.input || {}, null, 2),
              onSave: (s) => set('input', s.trim() ? JSON.parse(s) : undefined),
            })}>{T('events.edit', 'Edit…')} {() => ((a() as any)?.input ? JSON.stringify((a() as any).input).slice(0, 30) : '')}</button>
          </Row>
          {field('confirm', 'text', T('events.askFirst', 'Ask first'))}
        </>
      ) : kind === 'csv' ? (
        <>
          <Row label={T('events.collection', 'Collection')} hint={T('events.csvHint', 'Its rules of export say who may (a member: their own records)')}>
            <select class='cms-input' value={() => String((a() as any)?.collection || '')} onChange={(e: any) => set('collection', e.target.value)}>
              {ds.collections().map((c) => <option value={c.name}>{labelOf(c.def?.label as any, designerLang()) || c.name}</option>)}
            </select>
          </Row>
          <Row label={T('events.filter', 'Only')} hint={T('events.csvFilterHint', 'JSON, a value for each field; values may use {{ }}: {"month": "{{params.month}}"}')}>
            <button class='cms-btn' onClick={() => editText({
              title: T('events.filterJson', 'Only (JSON)'), json: true, value: JSON.stringify((a() as any)?.filter || {}, null, 2),
              onSave: (s) => set('filter', s.trim() && s.trim() !== '{}' ? JSON.parse(s) : undefined),
            })}>{T('events.edit', 'Edit…')} {() => ((a() as any)?.filter ? JSON.stringify((a() as any).filter).slice(0, 30) : '')}</button>
          </Row>
          {field('name', 'text', T('events.fileName', 'File name'))}
        </>
      ) : kind === 'call' ? (
        <>
          {field('name', 'select', T('events.function', 'Function'), [{ value: '', label: '—' }, ...ds.functions().map((f) => ({ value: f.name, label: `${labelOf(f.label as any, designerLang()) || f.name} (${f.name})` }))])}
          <Row label={T('events.arguments', 'Arguments')}>
            <button class='cms-btn' onClick={() => editText({
              title: T('events.argumentsJson', 'Arguments (JSON)'), json: true, value: JSON.stringify((a() as any)?.args || {}, null, 2),
              onSave: (s) => set('args', s.trim() ? JSON.parse(s) : undefined),
            })}>{T('events.edit', 'Edit…')}</button>
          </Row>
        </>
      ) : null}
    </div>
  );
};

/** a list of actions and the way to add one; made again only when the kinds of its actions change: not while a field is typed in */
const ActionsEditor = (p: { id: string; event: string; list: ActionList; depth: number }) => {
  const kinds = createMemo(() => p.list.get().map((a) => a.action).join(','));
  return (
    <div>
      {() => kinds().split(',').filter(Boolean).map((_, i) => <ActionEditor id={p.id} event={p.event} list={p.list} index={i} depth={p.depth} />)}
      <div style='padding:6px 10px 10px'>
        <select class='cms-input' onChange={(e: any) => {
          const def = ACTIONS.find((x) => x.action === e.target.value);
          e.target.value = '';
          if (def) p.list.set((list) => [...list, def.make()]);
        }}>
          <option value=''>{T('events.addAnAction', '+ Add an action…')}</option>
          {ACTIONS.filter((x) => p.depth < 3 || x.action !== 'if').map((x) => <option value={x.action}>{x.label()}</option>)}
        </select>
      </div>
    </div>
  );
};

export const EventsPanel = (p: { id: string }) => {
  const n = node(p.id);
  if (!n) return <div class='cms-empty'>{T('events.selectSomethingOnThe', 'Select something on the page')}</div>;
  const events = ds.schemas()[n.type]?.events || [];
  if (!events.length) return <div class='cms-empty'>{T('events.thisBlockHasNo', 'This block has no events: buttons and links have.')}</div>;
  return (
    <div>
      {events.map((event) => (
        <div class='cms-group'>
          <div class='cms-group-title'>{EVENT_LABELS[event]?.() || event}</div>
          <ActionsEditor id={p.id} event={event} list={eventList(p.id, event)} depth={0} />
        </div>
      ))}
      <div class='cms-hint' style='padding:10px'>
        {T('events.theActionsRunOne', 'The actions run one after another. A link field (the link of a button) is the same as Go to a page.')}
      </div>
    </div>
  );
};
