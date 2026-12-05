import { createSignal } from 'lupine.core';
import { createField } from 'lupine.web';
import { adminCall, AdminPage, attempt, Button, Card, createLoad, toast, toastError } from './ui/admin-ui';

/** config.json as it is */
export const AdminConfigPage = () => {
  const text = createField('');
  const [loaded, setLoaded] = createSignal(false);
  createLoad(() =>
    attempt(async () => {
      text.set(JSON.stringify((await adminCall('/config/load')).result, null, 4));
      setLoaded(true);
    })
  );
  const onSave = async () => {
    let json: any;
    try {
      json = JSON.parse(text());
    } catch (e) {
      return toastError('Config is not valid JSON');
    }
    await attempt(async () => {
      await adminCall('/config/save', { json });
      toast('Saved, and please refresh the page to load new configs');
    });
  };
  return (
    <AdminPage>
      <Card
        title='Settings (config.json)'
        actions={
          <Button kind='primary' disabled={() => !loaded()} onClick={onSave}>
            Save
          </Button>
        }
      >
        <textarea class='adm-input adm-mono' style={{ height: '65vh' }} spellcheck={false} {...text.input}></textarea>
      </Card>
    </AdminPage>
  );
};
