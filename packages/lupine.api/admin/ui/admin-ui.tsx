import { Accessor, createEffect, createSignal, encodeHtml, formatBytes } from 'lupine.core';
import { callUnload, For, getRenderPageProps, mountInnerComponent, rawHtml, VNode } from 'lupine.web';
import { ActionSheet, MessageBox, Toast } from 'lupine.native.components';
import { baseUrl } from '../service/fetch-data';
import { adminIcons } from './admin-icons';
import { bindAdminUiCss } from './admin-ui-css';

/* ---------------------------------------------------------------- server */
export class AdminError extends Error {
  constructor(message: string, public statusCode = 0) {
    super(message);
  }
}

/** POST /api/admin<path>; the answer, or an AdminError with the message of the server */
export const adminCall = async <T = any,>(path: string, body: any = {}): Promise<T> => {
  const { json } = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin' + path, body);
  if (!json || json.status !== 'ok')
    throw new AdminError(json?.message || 'No answer from the server', json?.statusCode);
  return json;
};

/** the address for links (downloads) */
export const adminUrl = (path: string, query: Record<string, string> = {}) =>
  baseUrl('/api/admin' + path) + (Object.keys(query).length ? '?' + new URLSearchParams(query) : '');

export const download = (url: string, name = '') => {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
};

/** data of the server with reload(); the last answer stays until the next one is there */
export const createLoad = <T = any,>(load: () => Promise<T>) => {
  const [data, setData] = createSignal<T | null>(null);
  const [error, setError] = createSignal('');
  let last = 0;
  const reload = async () => {
    const id = ++last;
    try {
      const value = await load();
      if (id !== last) return;
      setData(() => value);
      setError('');
    } catch (e: any) {
      if (id === last) setError(e.message);
    }
  };
  // again when a signal that load() reads (before its first await) changes
  createEffect(() => void reload());
  return Object.assign(data, { error, reload, set: setData });
};

/* ---------------------------------------------------------------- messages */
export const toast = (text: string) => Toast.success(encodeHtml(text));
export const toastError = (e: unknown) => Toast.error(encodeHtml((e as Error)?.message || String(e)));

/** runs it and shows what went wrong; false then */
export const attempt = async (fn: () => Promise<any>): Promise<boolean> => {
  try {
    await fn();
    return true;
  } catch (e) {
    toastError(e);
    return false;
  }
};

const sheetText = (text: string) => <div style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text}</div>;
export const confirmSheet = async (text: string, ok = 'OK') =>
  (await ActionSheet.select({ title: sheetText(text), options: [ok], cancelText: 'Cancel' })) === 0;
export const promptSheet = async (text: string, defaultValue = '') =>
  (await MessageBox.prompt({ title: sheetText(text), value: defaultValue }).then((v) => v ?? undefined))?.trim();

export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
    return true;
  } catch {
    toastError('Could not copy: please select and copy it');
    return false;
  }
};

/* ---------------------------------------------------------------- texts */
export const when = (time?: number | string | null) => (time ? new Date(time).toLocaleString() : '-');
export const duration = (s: number) =>
  s >= 86400
    ? `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`
    : s >= 3600
    ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`
    : `${Math.floor(s / 60)} min`;
export const bytes = (n: number) => formatBytes(n);

/* ---------------------------------------------------------------- parts */
export const Icon = ({ name, size = 18 }: { name: string; size?: number }) => (
  <span class='adm-icon' style={{ width: size + 'px', height: size + 'px' }}>
    {rawHtml(
      `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${
        adminIcons[name] || adminIcons.file
      }</svg>`
    )}
  </span>
);

type ButtonProps = {
  kind?: 'primary' | 'danger' | 'ghost';
  icon?: string;
  title?: string;
  disabled?: boolean | Accessor<boolean>;
  /** only the icon, small */
  small?: boolean;
  onClick: (e: any) => void;
  children?: any;
};
export const Button = (props: ButtonProps) => (
  <button
    type='button'
    class={['adm-btn', props.kind || '', props.small ? 'icon' : ''].join(' ')}
    title={props.title || ''}
    disabled={props.disabled || false}
    onClick={props.onClick}
  >
    {props.icon && <Icon name={props.icon} size={16} />}
    {props.children}
  </button>
);

export const Card = (props: { title?: any; actions?: any; children?: any }) => (
  <section class='adm-card'>
    {(props.title || props.actions) && (
      <div class='adm-card-head'>
        <h2 class='adm-card-title'>{props.title}</h2>
        <div class='adm-row tight'>{props.actions}</div>
      </div>
    )}
    {props.children}
  </section>
);

export const Field = (props: { label: string; hint?: string; children?: any }) => (
  <label class='adm-field'>
    <span class='adm-label'>{props.label}</span>
    {props.children}
    {props.hint && <span class='adm-muted adm-small'>{props.hint}</span>}
  </label>
);

export type Column<T> = { title: any; cell: (row: T) => any; class?: string; onSort?: () => void };
export const Table = <T,>(props: {
  columns: Column<T>[];
  rows: Accessor<T[]>;
  empty?: string | Accessor<string>;
  onRow?: (row: T) => void;
}) => (
  <div class='adm-table-wrap'>
    <table class='adm-table'>
      <thead>
        <tr>
          {props.columns.map((c) => (
            <th class={[c.class || '', c.onSort ? 'sort' : ''].join(' ')} onClick={() => c.onSort?.()}>
              {c.title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <For
          each={props.rows}
          fallback={
            <tr>
              <td class='empty' colSpan={props.columns.length}>
                {props.empty || 'Nothing here'}
              </td>
            </tr>
          }
        >
          {(row) => (
            <tr class={props.onRow ? 'click' : ''} onClick={() => props.onRow?.(row)}>
              {props.columns.map((c) => (
                <td class={c.class || ''}>{c.cell(row)}</td>
              ))}
            </tr>
          )}
        </For>
      </tbody>
    </table>
  </div>
);

/** name / value lines */
export const KeyValues = (props: { rows: [string, any][] }) => (
  <table class='adm-table adm-kv'>
    <tbody>
      {props.rows.map(([name, value]) => (
        <tr>
          <th>{name}</th>
          <td>{value}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

export const Pager = (props: {
  total: Accessor<number>;
  limit: Accessor<number>;
  offset: Accessor<number>;
  onChange: (offset: number) => void;
}) => (
  <div class='adm-pager'>
    <span class='adm-muted'>
      {() =>
        `${props.total() ? props.offset() + 1 : 0} - ${Math.min(
          props.total(),
          props.offset() + props.limit()
        )} / ${props.total()}`
      }
    </span>
    <Button
      icon='back'
      title='Previous'
      disabled={() => props.offset() <= 0}
      onClick={() => props.onChange(Math.max(0, props.offset() - props.limit()))}
    />
    <Button
      icon='forward'
      title='Next'
      disabled={() => props.offset() + props.limit() >= props.total()}
      onClick={() => props.onChange(props.offset() + props.limit())}
    />
  </div>
);

/** Enter searches; emptying it (or the clear of the browser) searches for '' */
export const SearchBox = (props: {
  placeholder?: string;
  value?: string;
  onSearch: (text: string) => void;
  onChange?: (text: string) => void;
}) => (
  <input
    class='adm-input'
    type='search'
    placeholder={props.placeholder || 'Search...'}
    value={props.value || ''}
    onKeyDown={(e: any) => e.key === 'Enter' && props.onSearch(e.target.value)}
    onInput={(e: any) => {
      props.onChange?.(e.target.value);
      if (!e.target.value) props.onSearch('');
    }}
  />
);

/** a select of texts */
export const SelectBox = <T extends string>(props: {
  options: readonly T[];
  value?: T;
  onChange: (value: T) => void;
}) => (
  <select class='adm-input' onChange={(e: any) => props.onChange(e.target.value)}>
    {props.options.map((v) => (
      <option value={v} selected={v === props.value}>
        {v}
      </option>
    ))}
  </select>
);

/** a select that is a menu of actions: shows label, runs the one chosen */
export const ActionMenu = (props: { label: string; items: readonly string[]; onSelect: (item: string) => void }) => (
  <select
    class='adm-input'
    onChange={(e: any) => {
      const v = e.target.value;
      e.target.selectedIndex = 0;
      props.onSelect(v);
    }}
  >
    <option value='' disabled selected>
      {props.label}
    </option>
    {props.items.map((v) => (
      <option value={v}>{v}</option>
    ))}
  </select>
);

export const Meter = ({ percent }: { percent: number }) => (
  <span class='adm-meter'>
    <span
      class={percent >= 90 ? 'err' : percent >= 75 ? 'warn' : ''}
      style={{ width: Math.min(100, percent) + '%' }}
    ></span>
  </span>
);

export const Notice = (props: { kind?: 'err'; children?: any }) => (
  <div class={'adm-notice ' + (props.kind || '')}>{props.children}</div>
);

/** a page of the dev admin */
export const AdminPage = (props: { children?: any; class?: string }) => (
  <div class={['adm-page', props.class || ''].join(' ')}>{props.children}</div>
);

/* ---------------------------------------------------------------- dialog */
export type DialogProps = {
  title: string;
  width?: string;
  /** gets close(); its buttons are the footer() */
  content: (close: () => void) => any;
  footer?: (close: () => void) => any;
  /** false: stay open (for example: not saved) */
  canClose?: () => boolean | Promise<boolean>;
  /** false: a click outside doesn't close it (a form that could lose what was typed) */
  closeOnMask?: boolean;
};
export const openDialog = async ({ title, width = '560px', content, footer, canClose, closeOnMask = true }: DialogProps) => {
  bindAdminUiCss();
  const base = document.createElement('div');
  let closed = false;
  const close = async () => {
    if (closed || (canClose && !(await canClose()))) return;
    closed = true;
    window.removeEventListener('keydown', onKey);
    callUnload(base);
    base.remove();
  };
  // only the topmost one, and not while a question is open above it
  const onKey = (e: KeyboardEvent) => {
    const all = document.querySelectorAll('.adm-dialog-mask');
    if (e.key === 'Escape' && all[all.length - 1]?.parentElement === base && !document.querySelector('.ln-overlays [data-testid$="-mask"]'))
      close();
  };
  window.addEventListener('keydown', onKey);
  document.body.appendChild(base);
  const css: any = {
    position: 'fixed',
    inset: '0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
    backgroundColor: 'var(--cover-mask-bg-color)',
    zIndex: 'var(--layer-float-window)',
    '.&-win': {
      display: 'flex',
      flexDirection: 'column',
      width,
      maxWidth: '100%',
      maxHeight: '92dvh',
      padding: '16px',
      boxSizing: 'border-box',
      borderRadius: '14px',
      backgroundColor: 'var(--primary-bg-color)',
      border: '1px solid var(--adm-line)',
    },
    '.&-body': { overflow: 'auto', flex: '1', minHeight: '0' },
    '.&-foot': { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px', alignItems: 'center' },
  };
  await mountInnerComponent(
    base,
    <div css={css} class='adm adm-dialog-mask' onMouseDown={(e: any) => closeOnMask && e.target === e.currentTarget && close()}>
      <div class='&-win adm-page' role='dialog' aria-label={title}>
        <div class='adm-card-head'>
          <h2 class='adm-card-title'>{title}</h2>
          <Button kind='ghost' small icon='close' title='Close' onClick={close} />
        </div>
        <div class='&-body'>{content(close)}</div>
        {footer && <div class='&-foot'>{footer(close)}</div>}
      </div>
    </div>
  );
  return close;
};

/** a dialog with buttons under it (the last one is the primary); handleClicked closes it when it wants */
export const buttonDialog = (o: {
  title: string;
  buttons: string[];
  width?: string;
  handleClicked: (index: number, close: () => void) => void;
  children: any;
}) =>
  openDialog({
    title: o.title,
    width: o.width,
    content: () => o.children,
    footer: (close) =>
      o.buttons.map((text, i) => (
        <Button kind={i === o.buttons.length - 1 ? 'primary' : undefined} onClick={() => o.handleClicked(i, close)}>
          {text}
        </Button>
      )),
  });

/** a collapsed hint at the bottom of a page (click the info icon to expand, e.g. required DB table SQL) */
export const CollapsibleHint = (props: { title?: string; text: string; sql?: string; children?: any }) => {
  const [open, setOpen] = createSignal(false);
  return (
    <div class='adm-fold-hint'>
      <button
        type='button'
        class='adm-fold-toggle'
        title={props.title || 'Database table hint'}
        aria-expanded={() => (open() ? 'true' : 'false')}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name='info' size={16} />
        <span>{props.title || 'Database tables'}</span>
        {() => <Icon name={open() ? 'chevron-up' : 'chevron-down'} size={14} />}
      </button>
      {() =>
        open() && (
          <div class='adm-fold-body'>
            <p class='adm-hint'>{props.text}</p>
            {props.sql && (
              <div class='adm-fold-sql'>
                <pre class='adm-log'>{props.sql}</pre>
                <Button icon='copy' kind='ghost' small title='Copy SQL' onClick={() => copyText(props.sql!)} />
              </div>
            )}
            {props.children}
          </div>
        )
      }
    </div>
  );
};

// NOTE: Keep this SQL in sync with packages/lupine.api/src/api/lupine-state.ts and any install.*.sql that defines $__lupine_state.
export const LUPINE_STATE_TABLE_SQL = `-- SQLite / MySQL / PostgreSQL (replace $__ with your table prefix, or run in DB > Run SQL)
CREATE TABLE IF NOT EXISTS $__lupine_state (
  name VARCHAR(190) NOT NULL PRIMARY KEY,
  value TEXT,
  updated_at VARCHAR(190)
);

-- SQL Server: use NVARCHAR(MAX) for value
-- Oracle: use VARCHAR2(190) for name/updated_at and CLOB for value`;

/** collapsible hint for pages that store runtime state in $__lupine_state */
export const LupineStateHint = (props: { feature: string }) => (
  <CollapsibleHint
    title='Table required ($__lupine_state)'
    text={`${props.feature} uses the $__lupine_state table when a database is configured (without a database, files in <data>/.lupine-state are used). If the database user has no CREATE TABLE permission (e.g. MySQL/PostgreSQL in production), create the table with the SQL below, or add it to install.<db>.sql and run DB > Create Tables.`}
    sql={LUPINE_STATE_TABLE_SQL}
  />
);
