import { createSignal } from 'lupine.core';
import { createField } from 'lupine.web';
import { adminCall, AdminPage, Button, Card, createLoad, Pager, Table, when } from './ui/admin-ui';

export const AuditTable = (props: { rows: () => any[] }) => (
  <Table
    columns={[
      { title: 'Time', cell: (r: any) => when(r.at) },
      { title: 'Who', cell: (r: any) => r.who },
      { title: 'Action', cell: (r: any) => r.action },
      { title: 'Detail', class: 'wrap', cell: (r: any) => r.detail },
      { title: 'Address', cell: (r: any) => r.ip },
    ]}
    rows={props.rows}
  />
);

/** who did what in the dev admin */
export const AdminAuditPage = () => {
  const LIMIT = 100;
  const q = createField('');
  const [offset, setOffset] = createSignal(0);
  const data = createLoad(() =>
    adminCall(`/audit/list?limit=${LIMIT}&offset=${offset()}&q=${encodeURIComponent(q())}`)
  );
  const onSearch = (e: any) => {
    setOffset(0);
    q.input.onInput(e);
  };
  return (
    <AdminPage>
      <Card
        title='Audit log'
        actions={
          <>
            <input class='adm-input' placeholder='Search ...' value={q} onInput={onSearch} />
            <Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />
          </>
        }
      >
        <AuditTable rows={() => data()?.rows || []} />
        <Pager total={() => data()?.total || 0} limit={() => LIMIT} offset={offset} onChange={setOffset} />
      </Card>
    </AdminPage>
  );
};
