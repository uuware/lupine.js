import { createSignal } from 'lupine.core';
import { For, Show } from 'lupine.web';
import { createField } from 'lupine.web';
import { adminCall, AdminPage, adminUrl, Button, Card, download, Notice, toast, toastError } from './ui/admin-ui';

const EXPORT_OPTIONS = [
  { key: 'menu', label: 'Menu', table: '$__s_menu' },
  { key: 'page', label: 'Page', table: '$__s_page' },
  { key: 'process', label: 'Process', table: '$__s_process' },
];

type TableResult = { succeeded: number; failed: number; errorMessage?: string[] };

/** menus, pages and processes from and to a file */
export const AdminDataPage = () => {
  const overwrite = createField(false);
  const tables = EXPORT_OPTIONS.map((o) => ({ ...o, on: createField(true) }));
  const [state, setState] = createSignal('');
  const [result, setResult] = createSignal<[string, TableResult][]>([]);
  let fileInput: HTMLInputElement;

  const doImport = async () => {
    const file = fileInput.files?.[0];
    if (!file) return toastError('Please select a .ljcsv file first.');
    setResult([]);
    setState('Uploading...');
    try {
      const lines = (await file.text()).split(/(?:\r\n|\r|\n)/g);
      const json = await adminCall('/data/import', { lines, overwrite: overwrite() });
      setResult(Object.entries(json.result) as [string, TableResult][]);
      setState('Import complete');
      toast('Import successful!');
    } catch (e: any) {
      setState(e.message);
      toastError(e);
    }
  };
  const doExport = () => {
    const keys = tables.filter((t) => t.on()).map((t) => t.key);
    if (!keys.length) return toastError('Please select at least one table to export.');
    download(adminUrl('/data/export', { tables: keys.join(',') }));
  };
  return (
    <AdminPage>
      <Card title='Import content data'>
        <p class='adm-hint'>
          Select a .ljcsv file exported from this system. The data will be merged into the current database.
        </p>
        <div class='adm-row'>
          <input ref={(el: any) => (fileInput = el)} type='file' accept='.ljcsv,.stcsv,.csv' />
          <Button kind='primary' icon='upload' onClick={doImport}>
            Upload &amp; Import
          </Button>
        </div>
        <label class='adm-check'>
          <input type='checkbox' {...overwrite.check} /> Overwrite existing records on conflict (Delete &amp; Re-insert)
        </label>
        <Show when={overwrite}>
          <Notice>
            Records in related tables referencing this table's PRIMARY KEY will also be deleted (FOREIGN KEY ... ON
            DELETE CASCADE)!
          </Notice>
        </Show>
        <p class='adm-hint'>{state}</p>
        <For each={result}>
          {([table, r]) => (
            <div>
              {`${table}: ${r.succeeded} succeeded, ${r.failed} failed.`}
              {(r.errorMessage || []).map((m) => (
                <div class='adm-muted adm-small'>{m}</div>
              ))}
            </div>
          )}
        </For>
      </Card>
      <Card
        title='Export content data'
        actions={
          <Button icon='download' onClick={doExport}>
            Export Selected
          </Button>
        }
      >
        {tables.map((t) => (
          <div>
            <label class='adm-check'>
              <input type='checkbox' {...t.on.check} /> {t.label} <span class='adm-muted'>{t.table}</span>
            </label>
          </div>
        ))}
      </Card>
    </AdminPage>
  );
};
