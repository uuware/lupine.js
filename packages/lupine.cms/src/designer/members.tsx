/** @jsxImportSource lupine.web */
// The members of the site (the accounts of visitors, CmsApi({ members: true })): search, their roles (pages and
// collections allow roles: staff, admin …), switch one off, a new password, a new member, delete.

import { createSignal, onMount } from 'lupine.web';
import { call } from './store';
import { askSure, ModalHost, openModal, panelCss, Row, T } from './ui';

interface MemberRow {
  id: number;
  email: string;
  name: string;
  roles: string[];
  status: 'active' | 'disabled';
  created_at: string;
  last_login: string;
}

const PAGE = 50;
const day = (s: string) => (s ? s.slice(0, 16).replace('T', ' ') : '');

export const CmsMembersPanel = () => {
  const [items, setItems] = createSignal<MemberRow[]>([]);
  const [total, setTotal] = createSignal(0);
  const [enabled, setEnabled] = createSignal(true);
  const [offset, setOffset] = createSignal(0);
  const [error, setError] = createSignal('');
  let q = '';

  const load = async () => {
    const r = await call(`admin/members?q=${encodeURIComponent(q)}&offset=${offset()}&limit=${PAGE}`);
    if (r.status !== 'ok') return setError(r.message || r.code);
    setError('');
    setEnabled(r.enabled !== false);
    setItems(r.items || []);
    setTotal(r.total || 0);
  };
  onMount(load);

  const save = async (data: object) => {
    const r = await call('admin/member/save', data);
    if (r.status !== 'ok') {
      const field = r.errors ? Object.keys(r.errors)[0] : '';
      return `${field ? field + ': ' : ''}${r.message || r.code}`;
    }
    await load();
    return '';
  };

  /** a member (none: a new one): name, roles, a new password */
  const edit = (m?: MemberRow) => {
    let email = m?.email || '';
    let name = m?.name || '';
    let roles = (m?.roles || ['member']).join(', ');
    let password = '';
    const [err, setErr] = createSignal('');
    openModal({
      title: m ? `${T('members.member', 'Member')} ${m.email}` : T('members.newMember', 'New member'),
      body: () => (
        <div class='cms-member-edit'>
          {m ? null : (
            <Row label={T('members.email', 'Email')}>
              <input class='cms-input cms-member-email' onInput={(e: any) => (email = e.target.value)} />
            </Row>
          )}
          <Row label={T('members.name', 'Name')}>
            <input class='cms-input cms-member-name' value={name} onInput={(e: any) => (name = e.target.value)} />
          </Row>
          <Row label={T('members.roles', 'Roles')} hint={T('members.commasBetweenMemberStaff', 'Commas between: member, staff, admin (the access of pages and collections names them)')}>
            <input class='cms-input cms-code cms-member-roles' value={roles} onInput={(e: any) => (roles = e.target.value)} />
          </Row>
          <Row label={m ? T('members.newPassword', 'New password') : T('members.password', 'Password')} hint={m ? T('members.emptyNotChangedA', 'Empty: not changed. A new one signs them out everywhere') : T('members.atLeast8Characters', 'At least 8 characters')}>
            <input class='cms-input cms-member-password' type='password' autocomplete='new-password' onInput={(e: any) => (password = e.target.value)} />
          </Row>
          <div class='cms-error'>{err}</div>
        </div>
      ),
      ok: async () => {
        const list = roles.split(',').map((x) => x.trim()).filter(Boolean);
        const e = await save(m ? { id: m.id, name, roles: list, ...(password ? { password } : {}) } : { email, name, roles: list, password });
        if (e) {
          setErr(e);
          return false;
        }
      },
      okText: T('members.save', 'Save'),
    });
  };

  const toggle = async (m: MemberRow) => {
    const e = await save({ id: m.id, status: m.status === 'active' ? 'disabled' : 'active' });
    if (e) setError(e);
  };
  const remove = async (m: MemberRow) => {
    const sure = await askSure(T('members.deleteEmail', 'Delete {email}? The records they saved stay (created_by m{id}).', { email: m.email, id: m.id }), {
      title: T('members.deleteTheMember', 'Delete the member'),
      okText: T('members.delete', 'Delete'),
      destructive: true,
    });
    if (!sure) return;
    const r = await call('admin/member/delete', { id: m.id });
    if (r.status !== 'ok') setError(r.message || r.code);
    await load();
  };

  return (
    <div css={panelCss} class='cms-members' style='padding:12px 16px;max-width:1000px'>
      {() =>
        enabled() ? null : (
          <div class='cms-notice' style='margin-bottom:10px'>
            <b>{T('members.offTitle', 'Members are switched off on this site.')}</b>{' '}
            {T('members.offHow', 'Visitors can not sign up or sign in, and no member can be made here. To switch them on: in api/src/service/api.ts of the app,')}{' '}
            <code class='cms-code'>{'new CmsApi({ …, members: true })'}</code>
            {T('members.offThen', ', then build and start the server again.')}
          </div>
        )
      }
      <div class='cms-line' style='gap:8px;margin-bottom:8px'>
        <input
          class='cms-input cms-grow cms-members-q' placeholder={T('members.emailOrName', 'Email or name')}
          onKeyDown={(e: any) => e.key === 'Enter' && ((q = e.target.value.trim()), setOffset(0), void load())}
        />
        <button class='cms-btn' onClick={() => void load()}>{T('members.search', 'Search')}</button>
        <button class='cms-btn cms-members-new' disabled={() => !enabled()} title={() => (enabled() ? '' : T('members.offTitle', 'Members are switched off on this site.'))} onClick={() => edit()}>{T('members.newMember', 'New member')}</button>
      </div>
      <div class='cms-error'>{error}</div>
      <table class='cms-table' style='width:100%;font-size:12px'>
        <tr>
          <th style='text-align:left'>id</th>
          <th style='text-align:left'>{T('members.email', 'Email')}</th>
          <th style='text-align:left'>{T('members.name', 'Name')}</th>
          <th style='text-align:left'>{T('members.roles', 'Roles')}</th>
          <th style='text-align:left'>{T('members.signedUp', 'Signed up')}</th>
          <th style='text-align:left'>{T('members.lastSignIn', 'Last sign-in')}</th>
          <th></th>
        </tr>
        {() =>
          items().map((m) => (
            <tr class={`cms-member-row cms-member-${m.id}`} style={m.status === 'disabled' ? 'opacity:.5' : ''}>
              <td>{m.id}</td>
              <td class='cms-code'>{m.email}</td>
              <td>{m.name}</td>
              <td class='cms-code'>{m.roles.join(', ')}</td>
              <td>{day(m.created_at)}</td>
              <td>{day(m.last_login)}</td>
              <td style='white-space:nowrap;text-align:right'>
                <button class='cms-btn small cms-member-edit-btn' onClick={() => edit(m)}>{T('members.edit', 'Edit')}</button>{' '}
                <button class='cms-btn small' onClick={() => void toggle(m)}>{m.status === 'active' ? T('members.switchOff', 'Switch off') : T('members.switchOn', 'Switch on')}</button>{' '}
                <button class='cms-btn small' style='color:var(--cms-red)' title={T('members.delete', 'Delete')} onClick={() => void remove(m)}>×</button>
              </td>
            </tr>
          ))
        }
      </table>
      <div class='cms-line' style='gap:8px;margin-top:8px'>
        <span class='cms-hint'>{() => T('members.inAll', '{n} in all', { n: total() })}</span>
        <span class='cms-grow'></span>
        <button class='cms-btn small' disabled={() => offset() === 0} onClick={() => (setOffset(Math.max(0, offset() - PAGE)), void load())}>‹</button>
        <button class='cms-btn small' disabled={() => offset() + PAGE >= total()} onClick={() => (setOffset(offset() + PAGE), void load())}>›</button>
      </div>
      <ModalHost />
    </div>
  );
};
