import { createMemo } from 'lupine.core';
import { HEditor } from 'lupine.web.components';
import { createField, Field as FieldSignal } from 'lupine.web';
import { AdminSelectPage } from './admin-page-list';
import { adminCall, AdminPage, Button, buttonDialog, Card, createLoad, Field, toast, toastError } from './ui/admin-ui';

export interface SettingItem {
  label: string;
  type: string;
  name: string;
  tip?: string;
  options?: { value: string; label: string }[];
}

export interface SettingGroup {
  groupName: string;
  items: SettingItem[];
}

const insertAt = <T,>(list: T[], added: T[], index: number) =>
  list.splice(index >= 0 ? index : list.length, 0, ...added);

/** for the extension points of the apps: groups and items before others, or at the end */
export const insertSettingGroups = (all: SettingGroup[], groups: SettingGroup[], beforeGroupName?: string) =>
  insertAt(
    all,
    groups,
    all.findIndex((g) => g.groupName === beforeGroupName)
  );
export const insertSettingItems = (
  all: SettingGroup[],
  groupName: string,
  items: SettingItem[],
  beforeItemName?: string
) => {
  const group = all.find((g) => g.groupName === groupName);
  group &&
    insertAt(
      group.items,
      items,
      group.items.findIndex((i) => i.name === beforeItemName)
    );
};

const editHtml = (title: string, field: FieldSignal<any>) => {
  let editor: HEditor | undefined;
  void buttonDialog({
    title: `Edit ${title}`,
    width: '80%',
    buttons: ['Cancel', 'Save'],
    handleClicked: (index, close) => {
      if (index === 1 && editor) field.set(editor.getHtml());
      close();
    },
    children: (
      <div style={{ height: '500px', display: 'flex', flexDirection: 'column' }}>
        <div
          // the editor needs the element in the page
          ref={(el: any) => setTimeout(() => (editor = HEditor.getEditor(el, field())), 0)}
          style={{ flex: 1, border: 'var(--primary-border)', borderRadius: '4px', overflow: 'hidden' }}
        ></div>
      </div>
    ),
  });
};
const selectPage = (field: FieldSignal<any>) =>
  AdminSelectPage({
    isMultiple: false,
    selectedIds: field() ? [field()] : [],
    isComponentOnly: false,
    handleSelectedIds: (ids: string[]) => field.set(ids[0] || ''),
  });

const SettingInput = ({ item, field }: { item: SettingItem; field: FieldSignal<any> }) => {
  if (item.type === 'select') {
    return (
      <select class='adm-input' onChange={field.input.onInput}>
        {item.options?.map((o) => (
          <option value={o.value} selected={() => o.value === field()}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  const onMore =
    item.type === 'html'
      ? () => editHtml(item.label, field)
      : item.type === 'cms-page'
      ? () => selectPage(field)
      : null;
  return (
    <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
      <input type={onMore ? 'text' : item.type} class='adm-input' {...field.input} />
      {onMore && <Button onClick={onMore}>...</Button>}
    </div>
  );
};

/** the settings page of an API: read, show the groups, write */
export const SettingsPage = (props: {
  title: string;
  groups: SettingGroup[];
  api: 'web' | 'api';
  onSaved?: () => void;
}) => {
  // an item may be in more than one group: the same value
  const fields = new Map<string, FieldSignal<any>>();
  const items = props.groups.flatMap((g) => g.items);
  items.forEach((i) => fields.has(i.name) || fields.set(i.name, createField<any>(i.type === 'checkbox' ? false : '')));
  const values = () =>
    Object.fromEntries(
      items.map((i) => [i.name, i.type === 'checkbox' ? (fields.get(i.name)!() ? '1' : '') : fields.get(i.name)!()])
    );
  const saved = createLoad(async () => {
    const result = (await adminCall('/settings/read-' + props.api)).result || {};
    for (const i of items) {
      const v = result[i.name];
      fields.get(i.name)!.set(i.type === 'checkbox' ? v === '1' || v === 1 || v === true : v ?? '');
    }
    return JSON.stringify(values());
  });
  const changed = createMemo(() => saved() !== null && JSON.stringify(values()) !== saved());
  const onSave = async () => {
    try {
      const { message } = await adminCall('/settings/write-' + props.api, values());
      saved.set(JSON.stringify(values()));
      props.onSaved?.();
      toast(message || 'Done');
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <AdminPage>
      <Card
        title={props.title}
        actions={
          <>
            <span class='adm-muted'>{() => (changed() ? 'not saved' : '')}</span>
            <Button kind='primary' disabled={() => saved() === null} onClick={onSave}>
              Save
            </Button>
          </>
        }
      >
        <div class='adm-muted'>{saved.error}</div>
      </Card>
      {props.groups.map((group) => (
        <Card title={group.groupName}>
          {group.items.map((item) =>
            item.type === 'checkbox' ? (
              <div class='adm-field'>
                <label class='adm-check'>
                  <input type='checkbox' {...fields.get(item.name)!.check} /> {item.label}
                </label>
                {item.tip && <span class='adm-muted adm-small'>{item.tip}</span>}
              </div>
            ) : (
              <Field label={item.label} hint={item.tip}>
                <SettingInput item={item} field={fields.get(item.name)!} />
              </Field>
            )
          )}
        </Card>
      ))}
    </AdminPage>
  );
};
