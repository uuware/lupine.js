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
  { action: 'go', label: () => T('打开页面', 'Go to a page'), make: () => ({ action: 'go', to: '/' }) },
  { action: 'back', label: () => T('返回', 'Go back'), make: () => ({ action: 'back' }) },
  { action: 'open', label: () => T('打开网址（新窗口）', 'Open an address'), make: () => ({ action: 'open', url: 'https://' }) },
  { action: 'toast', label: () => T('显示提示', 'Show a message'), make: () => ({ action: 'toast', text: '', kind: 'info' }) },
  { action: 'set', label: () => T('设置页面状态', 'Set a value of the page'), make: () => ({ action: 'set', name: 'count', value: { $expr: 'state.count + 1' } }) },
  { action: 'lang', label: () => T('切换语言', 'Switch the language'), make: () => ({ action: 'lang', lang: 'en' }) },
  { action: 'call', label: () => T('调用应用的函数', "Call the app's function"), make: () => ({ action: 'call', name: '' }) },
  { action: 'form.submit', label: () => T('提交所在的表单', 'Send the form it is in'), make: () => ({ action: 'form.submit' }) },
  { action: 'reload', label: () => T('重新载入页面数据', 'Load the data of the page again'), make: () => ({ action: 'reload' }) },
  { action: 'flow.run', label: () => T('运行流程（服务器上）', 'Run a flow (on the server)'), make: () => ({ action: 'flow.run', flow: '' }) },
  { action: 'member.logout', label: () => T('会员退出登录', 'Sign the member out'), make: () => ({ action: 'member.logout' }) },
];

const EVENT_LABELS: { [e: string]: () => string } = {
  press: () => T('点击时', 'When pressed'),
  change: () => T('改变时', 'When changed'),
  submit: () => T('提交时', 'When submitted'),
  load: () => T('显示时', 'When shown'),
  success: () => T('提交成功后（record：保存的记录）', 'When it was saved (record: the record)'),
  error: () => T('提交失败时（error.message）', 'When it failed (error.message)'),
};

const setList = (id: string, event: string, fn: (list: ActionDef[]) => ActionDef[], merge?: string) =>
  updateNode(id, (n) => {
    const events = { ...(n.events || {}) };
    const list = fn([...(events[event] || [])]);
    if (list.length) events[event] = list;
    else delete events[event];
    return { ...n, events: Object.keys(events).length ? events : undefined };
  }, merge);

const ActionEditor = (p: { id: string; event: string; index: number }) => {
  const a = () => node(p.id)?.events?.[p.event]?.[p.index];
  const set = (key: string, v: unknown) =>
    setList(p.id, p.event, (list) => {
      const next: any = { ...list[p.index] };
      if (v === undefined) delete next[key];
      else next[key] = v;
      list[p.index] = next;
      return list;
    }, `action:${p.id}:${p.event}:${p.index}:${key}`);
  const kind = a()?.action;
  // what the event gives: the record that was saved, the error
  const eventNames = () => {
    if (p.event === 'error') return ['error.message', 'error.code'];
    if (p.event !== 'success') return [];
    const c = formCollectionAround(p.id);
    return ['record.id', ...(c?.fields || []).map((f) => `record.${f.name}`)];
  };
  const field = (name: string, type: 'text' | 'link' | 'expr' | 'select', label: string, options?: { value: string; label: string }[]) => (
    <Row label={label}>
      <FieldEditor field={{ name, type, label, options, bindable: type !== 'select' }} value={() => (a() as any)?.[name] as Value | undefined} onChange={(v) => set(name, v)} names={eventNames} />
    </Row>
  );
  const move = (d: number) =>
    setList(p.id, p.event, (list) => {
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
        <button class='cms-btn small' title={T('上移', 'Up')} onClick={() => move(-1)}>↑</button>
        <button class='cms-btn small' title={T('下移', 'Down')} onClick={() => move(1)}>↓</button>
        <button class='cms-btn small' title={T('删除', 'Remove')} onClick={() => setList(p.id, p.event, (list) => list.filter((_, i) => i !== p.index))}>×</button>
      </div>
      {kind === 'go' ? (
        <>
          <Row label={T('页面', 'Page')}>
            <LinkInput value={() => (typeof (a() as any)?.to === 'string' ? (a() as any).to : '')} onChange={(v) => set('to', v)} />
          </Row>
          <Row label={T('替换历史', 'Replace')}>
            <input type='checkbox' checked={() => !!(a() as any)?.replace} onChange={(e: any) => set('replace', e.target.checked || undefined)} />
          </Row>
        </>
      ) : kind === 'open' ? (
        field('url', 'link', T('网址', 'Address'))
      ) : kind === 'toast' ? (
        <>
          {field('text', 'text', T('文字', 'Text'))}
          {field('kind', 'select', T('类型', 'Kind'), [{ value: 'info', label: T('信息', 'Info') }, { value: 'success', label: T('成功', 'Success') }, { value: 'error', label: T('错误', 'Error') }])}
        </>
      ) : kind === 'set' ? (
        <>
          <Row label={T('名字', 'Name')} hint='state.name'>
            <input class='cms-input cms-code' value={() => (a() as any)?.name || ''} onInput={(e: any) => set('name', e.target.value)} />
          </Row>
          <Row label={T('值', 'Value')} hint={T('表达式：state.count + 1', 'An expression: state.count + 1')}>
            <FieldEditor field={{ name: 'value', type: 'text', label: 'value', bindable: true }} value={() => (a() as any)?.value} onChange={(v) => set('value', v)} names={eventNames} />
          </Row>
        </>
      ) : kind === 'lang' ? (
        field('lang', 'select', T('语言', 'Language'), ds.site().langs.map((l) => ({ value: l, label: ds.site().langNames?.[l] || l })))
      ) : kind === 'flow.run' ? (
        <>
          <Row label={T('流程', 'Flow')} hint={T('后面的动作只在它成功后做', 'The next actions run only when it went right')}>
            <FlowSelect value={() => String((a() as any)?.flow || '')} onChange={(v) => set('flow', v || '')} only={['manual']} />
          </Row>
          <Row label={T('输入', 'Input')} hint={T('JSON；值可以用 {{ }}：{"id": "{{item.id}}"}', 'JSON; values may use {{ }}: {"id": "{{item.id}}"}')}>
            <button class='cms-btn' onClick={() => editText({
              title: T('输入（JSON）', 'Input (JSON)'), json: true, value: JSON.stringify((a() as any)?.input || {}, null, 2),
              onSave: (s) => set('input', s.trim() ? JSON.parse(s) : undefined),
            })}>{T('编辑…', 'Edit…')} {() => ((a() as any)?.input ? JSON.stringify((a() as any).input).slice(0, 30) : '')}</button>
          </Row>
          {field('confirm', 'text', T('先问一句', 'Ask first'))}
        </>
      ) : kind === 'call' ? (
        <>
          {field('name', 'select', T('函数', 'Function'), [{ value: '', label: '—' }, ...ds.functions().map((f) => ({ value: f.name, label: `${labelOf(f.label as any, designerLang()) || f.name} (${f.name})` }))])}
          <Row label={T('参数', 'Arguments')}>
            <button class='cms-btn' onClick={() => editText({
              title: T('参数（JSON）', 'Arguments (JSON)'), json: true, value: JSON.stringify((a() as any)?.args || {}, null, 2),
              onSave: (s) => set('args', s.trim() ? JSON.parse(s) : undefined),
            })}>{T('编辑…', 'Edit…')}</button>
          </Row>
        </>
      ) : null}
    </div>
  );
};

/** the kinds of the actions (the editors are made again only when these change: not while a field is typed in) */
const kindsOf = (id: string, event: string) => createMemo(() => (node(id)?.events?.[event] || []).map((a) => a.action).join(','));

export const EventsPanel = (p: { id: string }) => {
  const n = node(p.id);
  if (!n) return <div class='cms-empty'>{T('选择页面上的一个元素', 'Select something on the page')}</div>;
  const events = ds.schemas()[n.type]?.events || [];
  if (!events.length) return <div class='cms-empty'>{T('这个元素没有事件。按钮、链接等才有。', 'This block has no events: buttons and links have.')}</div>;
  return (
    <div>
      {events.map((event) => {
        const kinds = kindsOf(p.id, event);
        return (
        <div class='cms-group'>
          <div class='cms-group-title'>{EVENT_LABELS[event]?.() || event}</div>
          {() => kinds().split(',').filter(Boolean).map((_, i) => <ActionEditor id={p.id} event={event} index={i} />)}
          <div style='padding:6px 10px 10px'>
            <select class='cms-input' onChange={(e: any) => {
              const def = ACTIONS.find((x) => x.action === e.target.value);
              e.target.value = '';
              if (def) setList(p.id, event, (list) => [...list, def.make()]);
            }}>
              <option value=''>{T('+ 添加动作…', '+ Add an action…')}</option>
              {ACTIONS.map((x) => <option value={x.action}>{x.label()}</option>)}
            </select>
          </div>
        </div>
        );
      })}
      <div class='cms-hint' style='padding:10px'>
        {T('动作依次执行。链接字段（如按钮的“链接”）和这里的“打开页面”效果一样。', 'The actions run one after another. A link field (the link of a button) is the same as Go to a page.')}
      </div>
    </div>
  );
};
