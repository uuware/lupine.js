import { createSignal } from 'lupine.core';
import { For, Show } from 'lupine.web';
import { createField } from 'lupine.web';
import {
  adminCall,
  AdminPage,
  adminUrl,
  attempt,
  Button,
  Card,
  confirmSheet,
  createLoad,
  download,
  Notice,
  openDialog,
  Pager,
  toast,
} from './ui/admin-ui';

type DbColumn = { name: string; type: string; pk: boolean; nullable: boolean };
type DbRow = { values: Record<string, any>; key?: Record<string, any> };
type DbData = { columns: DbColumn[]; editable: boolean; total: number; rows: DbRow[] };

const OPS = ['=', '!=', '<', '>', '<=', '>=', 'LIKE', 'NOT LIKE', 'IS NULL', 'IS NOT NULL'];
const MASK = '••••';
const isBytes = (v: any) => !!v && typeof v === 'object' && '$base64' in v;
const toText = (v: any) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const isNumber = (type: string) => /int|real|float|double|numeric|decimal|number/i.test(type);
// numbers as numbers when that is exact
const toValue = (text: string, type: string) =>
  isNumber(type) && /^-?\d+(\.\d+)?$/.test(text.trim()) && String(Number(text)) === text.trim() ? Number(text) : text;

const Cell = ({ value }: { value: any }) =>
  value === null ? (
    <i class='adm-muted'>null</i>
  ) : isBytes(value) ? (
    <i class='adm-muted'>{`bytes (${atob(value.$base64).length})`}</i>
  ) : (
    <span>{toText(value).slice(0, 200)}</span>
  );

const openRow = (table: string, data: DbData, row: DbRow | null, onDone: () => void) => {
  const editable = !row || !!row.key;
  const fields = data.columns.map((c) => {
    const old = row?.values[c.name];
    const hidden = old === MASK;
    const value = createField(hidden ? '' : toText(old));
    const isNull = createField(row ? old === null : false);
    return { ...c, old, hidden, value, isNull, bytes: isBytes(old) };
  });
  // only what was changed; for a new row what was filled in
  const changes = () => {
    const out: Record<string, any> = {};
    for (const f of fields) {
      if (f.bytes) continue;
      if (f.isNull()) {
        if (!row || f.old !== null) out[f.name] = null;
      } else if (f.hidden || !row ? f.value() !== '' : f.old === null || f.value() !== toText(f.old)) {
        out[f.name] = toValue(f.value(), f.type);
      }
    }
    return out;
  };
  openDialog({
    title: (row ? 'Row of ' : 'New row of ') + table,
    width: '760px',
    content: () => (
      <div>
        <p class='adm-hint'>
          {!editable
            ? 'This row has no key: it can only be changed with SQL.'
            : row
            ? 'Only changed columns are saved.'
            : 'Empty fields get the default of the column.'}
        </p>
        {fields.map((f) => (
          <div class='adm-field'>
            <div class='adm-row tight'>
              <span class='adm-label'>{f.name}</span>
              {f.pk && <span class='adm-tag warn'>PK</span>}
              <span class='adm-muted adm-small adm-grow'>{f.type + (f.nullable ? '' : ' · NOT NULL')}</span>
              {f.nullable && !f.bytes && (
                <label class='adm-check adm-small'>
                  <input type='checkbox' {...f.isNull.check} /> NULL
                </label>
              )}
            </div>
            {f.bytes ? (
              <span class='adm-muted'>binary</span>
            ) : f.value().length > 60 || f.value().includes('\n') ? (
              <textarea class='adm-input adm-mono' rows={6} disabled={f.isNull} {...f.value.input}></textarea>
            ) : (
              <input
                class='adm-input'
                disabled={f.isNull}
                placeholder={f.hidden ? 'hidden: type a new value to replace it' : ''}
                {...f.value.input}
              />
            )}
          </div>
        ))}
      </div>
    ),
    footer: (close) => (
      <>
        {editable && (
          <Button
            kind='primary'
            onClick={() =>
              attempt(async () => {
                const set = changes();
                if (row && !Object.keys(set).length) return close();
                await (row
                  ? adminCall('/db/rows/update', { table, key: row.key, set })
                  : adminCall('/db/rows/insert', { table, values: set }));
                toast('Saved');
                close();
                onDone();
              })
            }
          >
            Save
          </Button>
        )}
        <Button onClick={close}>Cancel</Button>
        <span class='adm-grow'></span>
        {row?.key && (
          <Button
            kind='danger'
            icon='trash'
            onClick={async () => {
              if (await confirmSheet("Delete this row?\nThis can't be undone.", 'Delete')) {
                await attempt(async () => {
                  await adminCall('/db/rows/delete', { table, keys: [row.key] });
                  close();
                  onDone();
                });
              }
            }}
          >
            Delete
          </Button>
        )}
      </>
    ),
  });
};

const openImport = (table: string, onDone: () => void) => {
  const text = createField('');
  const overwrite = createField(false);
  const onFile = async (e: any) => e.target.files[0] && text.set(await e.target.files[0].text());
  openDialog({
    title: 'Import into ' + table,
    width: '760px',
    content: () => (
      <div>
        <p class='adm-hint'>
          CSV with a line of column names, or a JSON array of objects. All rows are imported, or none.
        </p>
        <div class='adm-row'>
          <input type='file' accept='.csv,.json' onChange={onFile} />
          <label class='adm-check'>
            <input type='checkbox' {...overwrite.check} /> change rows with the same key
          </label>
        </div>
        <textarea class='adm-input adm-mono' rows={12} {...text.input}></textarea>
      </div>
    ),
    footer: (close) => (
      <Button
        kind='primary'
        onClick={() =>
          attempt(async () => {
            const r = await adminCall('/db/rows/import', { table, text: text(), overwrite: overwrite() });
            toast(`${r.rows} rows, ${r.updated} of them changed`);
            close();
            onDone();
          })
        }
      >
        Import
      </Button>
    ),
  });
};

/** the rows of a table: sort, filter, change, export, import */
export const TableDataPage = ({ tableName }: { tableName: string }) => {
  const [limit, setLimit] = createSignal(50);
  const [offset, setOffset] = createSignal(0);
  const [order, setOrder] = createSignal('');
  const [filter, setFilter] = createSignal<{ col: string; op: string; val: string } | null>(null);
  const col = createField('');
  const op = createField('=');
  const val = createField('');
  const [selected, setSelected] = createSignal<DbRow[]>([]);
  const query = () => ({ table: tableName, order: order(), ...(filter() || {}) });
  const data = createLoad<DbData>(async () => {
    const d = await adminCall('/db/rows/list', { ...query(), limit: limit(), offset: offset() });
    setSelected([]);
    if (!col()) col.set(d.columns[0]?.name || '');
    return d;
  });
  const editable = () => !!data()?.editable;
  const restart = (fn: () => void) => {
    setOffset(0);
    fn();
  };
  const sort = (name: string) =>
    restart(() => setOrder((o) => (o === name ? '-' + name : o === '-' + name ? '' : name)));
  const toggle = (row: DbRow) => setSelected((s) => (s.includes(row) ? s.filter((r) => r !== row) : [...s, row]));
  const onDelete = async () => {
    if (!(await confirmSheet(`Delete ${selected().length} rows?\nThis can't be undone.`, 'Delete'))) return;
    await attempt(() => adminCall('/db/rows/delete', { table: tableName, keys: selected().map((r) => r.key) }));
    data.reload();
  };
  const onExport = async (format: string) => {
    const secrets = await confirmSheet(
      'Export passwords, tokens and hashes too?\n"Cancel" exports them as ••••',
      'With secrets'
    );
    download(adminUrl('/db/rows/export', { ...(query() as any), format, ...(secrets ? { secrets: '1' } : {}) }));
  };
  const Head = () => (
    <tr>
      <Show when={editable}>
        <th style={{ width: '24px' }}></th>
      </Show>
      <For each={() => data()?.columns || []}>
        {(c) => (
          <th class='sort' title={c.type + (c.nullable ? '' : ', NOT NULL')} onClick={() => sort(c.name)}>
            {c.name}
            {c.pk ? ' (PK)' : ''}
            {() => (order() === c.name ? ' ▲' : order() === '-' + c.name ? ' ▼' : '')}
          </th>
        )}
      </For>
    </tr>
  );
  return (
    <AdminPage>
      <Card
        title={tableName}
        actions={
          <>
            <Show when={() => selected().length}>
              <Button kind='danger' icon='trash' onClick={onDelete}>
                {() => `Delete ${selected().length}`}
              </Button>
            </Show>
            <Button
              icon='plus'
              kind='primary'
              disabled={() => !data()}
              onClick={() => openRow(tableName, data()!, null, data.reload)}
            >
              New row
            </Button>
            <Button icon='download' onClick={() => onExport('csv')}>
              CSV
            </Button>
            <Button icon='download' onClick={() => onExport('json')}>
              JSON
            </Button>
            <Button icon='upload' onClick={() => openImport(tableName, data.reload)}>
              Import
            </Button>
            <Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />
          </>
        }
      >
        <form
          class='adm-row'
          onSubmit={(e: Event) => {
            e.preventDefault();
            restart(() => setFilter({ col: col(), op: op(), val: val() }));
          }}
        >
          <select class='adm-input' onChange={col.input.onInput}>
            <For each={() => data()?.columns || []}>
              {(c) => (
                <option value={c.name} selected={c.name === col()}>
                  {c.name}
                </option>
              )}
            </For>
          </select>
          <select class='adm-input' onChange={op.input.onInput}>
            {OPS.map((o) => (
              <option value={o}>{o}</option>
            ))}
          </select>
          <input class='adm-input' placeholder='value' disabled={() => op().startsWith('IS')} {...val.input} />
          <button class='adm-btn' type='submit'>
            Filter
          </button>
          <Show when={filter}>
            <Button kind='ghost' onClick={() => restart(() => setFilter(null))}>
              Clear
            </Button>
          </Show>
        </form>
        <Show when={data.error}>
          <Notice kind='err'>{data.error}</Notice>
        </Show>
        <div class='adm-table-wrap'>
          <table class='adm-table'>
            <thead>
              <Head />
            </thead>
            <tbody>
              <For
                each={() => data()?.rows || []}
                fallback={
                  <tr>
                    <td class='empty'>No data.</td>
                  </tr>
                }
              >
                {(row) => (
                  <tr class='click' onClick={() => openRow(tableName, data()!, row, data.reload)}>
                    {row.key && (
                      <td onClick={(e: Event) => e.stopPropagation()}>
                        <input type='checkbox' checked={() => selected().includes(row)} onChange={() => toggle(row)} />
                      </td>
                    )}
                    {Object.values(row.values).map((v) => (
                      <td>
                        <Cell value={v} />
                      </td>
                    ))}
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </div>
        <div class='adm-row'>
          <span class='adm-muted'>Rows per page</span>
          <select class='adm-input' onChange={(e: any) => restart(() => setLimit(Number(e.target.value)))}>
            {[20, 50, 100, 500].map((n) => (
              <option value={String(n)} selected={n === 50}>
                {String(n)}
              </option>
            ))}
          </select>
          <span class='adm-grow'></span>
          <Pager total={() => data()?.total || 0} limit={limit} offset={offset} onChange={setOffset} />
        </div>
      </Card>
    </AdminPage>
  );
};
