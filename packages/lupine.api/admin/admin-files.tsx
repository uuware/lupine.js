import { createMemo, createSignal } from 'lupine.core';
import { adminCall, AdminPage, Card, createLoad } from './ui/admin-ui';
import { FileBrowser } from './ui/file-browser';

const ROOT_KEY = 'admin-files.root';

/** the files of the server: web, data and logs of this app; all with DEV_ENABLE_FILES=true */
export const AdminFilesPage = () => {
  const data = createLoad(() => adminCall('/files/roots'));
  const [key, setKey] = createSignal(localStorage.getItem(ROOT_KEY) || 'web');
  const onRoot = (e: any) => {
    localStorage.setItem(ROOT_KEY, e.target.value);
    setKey(e.target.value);
  };
  const root = createMemo(() => data()?.roots.find((r: any) => r.key === key()) || data()?.roots[0]);
  return (
    <AdminPage>
      <Card
        title='Files'
        actions={
          <select class='adm-input' title='Folder' onChange={onRoot}>
            {() =>
              data()?.roots.map((r: any) => (
                <option value={r.key} selected={r.key === root()?.key}>
                  {r.label}
                </option>
              ))
            }
          </select>
        }
      >
        {() => root() && <FileBrowser root={root().key} label={root().label} />}
      </Card>
    </AdminPage>
  );
};
