import { encodeHtml } from 'lupine.core';
import { createField } from 'lupine.web';
import { Toast } from 'lupine.native.components';
import { wipeTables } from './admin-backup';
import { adminFrameHelper } from './admin-frame-helper';
import { TableDataPage } from './admin-table-data';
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
  Table,
  toast,
} from './ui/admin-ui';

type DbTableRow = { name: string; count: number };

export const TableListPage = () => {
  const search = createField('');
  const data = createLoad<DbTableRow[]>(async () => (await adminCall('/db/tables/list')).result);
  const rows = () => (data() || []).filter((t) => t.name.toLowerCase().includes(search().trim().toLowerCase()));
  let fileInput: HTMLInputElement;

  const open = (name: string) => adminFrameHelper.addPanel('Table: ' + name, <TableDataPage tableName={name} />);
  const change = async (path: string, question: string, done: string) => {
    if (!(await confirmSheet(question + "\nThis can't be undone."))) return;
    await attempt(async () => {
      await adminCall(path);
      toast(done);
    });
    data.reload();
  };
  const onWipe = async (mode: 'TRUNCATE' | 'DROP') => {
    await wipeTables(mode, data()?.length || 0);
    data.reload();
  };
  const onFile = async (e: any) => {
    const file: File | undefined = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    await attempt(async () => {
      const { result } = await adminCall('/db/tables/upload', new Uint8Array(await file.arrayBuffer()));
      Toast.info(encodeHtml(JSON.stringify(result, null, ' ')), 600000);
    });
    data.reload();
  };
  return (
    <AdminPage>
      <Card
        title='Tables'
        actions={
          <>
            <input class='adm-input' placeholder='Search' {...search.input} />
            <Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />
            <Button icon='download' onClick={() => download(adminUrl('/db/tables/download'))}>
              Download all data
            </Button>
            <Button icon='upload' title='Adds the rows of a downloaded file' onClick={() => fileInput.click()}>
              Upload
            </Button>
            <input
              ref={(el: any) => (fileInput = el)}
              type='file'
              accept='.ljcsv,.stcsv,.csv'
              style={{ display: 'none' }}
              onChange={onFile}
            />
            <Button kind='danger' onClick={() => onWipe('TRUNCATE')}>
              Truncate all
            </Button>
            <Button kind='danger' onClick={() => onWipe('DROP')}>
              Drop all
            </Button>
          </>
        }
      >
        <Table
          columns={[
            { title: 'Table', cell: (t: DbTableRow) => <span class='adm-link'>{t.name}</span> },
            { title: 'Rows', class: 'num', cell: (t) => String(t.count) },
            {
              title: '',
              class: 'act',
              cell: (t) => (
                <div class='adm-row tight' style={{ flexWrap: 'nowrap' }} onClick={(e: Event) => e.stopPropagation()}>
                  <Button
                    icon='download'
                    kind='ghost'
                    small
                    title='Download (.ljcsv)'
                    onClick={() => download(adminUrl('/db/table/download/' + encodeURIComponent(t.name)))}
                  />
                  <Button
                    kind='ghost'
                    onClick={() =>
                      change(
                        '/db/table/truncate/' + encodeURIComponent(t.name),
                        `Remove all rows of ${t.name}?`,
                        'Truncated: ' + t.name
                      )
                    }
                  >
                    Truncate
                  </Button>
                  <Button
                    kind='ghost'
                    onClick={() =>
                      change(
                        '/db/table/drop/' + encodeURIComponent(t.name),
                        `Drop the table ${t.name}?`,
                        'Dropped: ' + t.name
                      )
                    }
                  >
                    Drop
                  </Button>
                </div>
              ),
            },
          ]}
          rows={rows}
          empty={() => data.error() || 'No tables'}
          onRow={(t) => open(t.name)}
        />
      </Card>
    </AdminPage>
  );
};
