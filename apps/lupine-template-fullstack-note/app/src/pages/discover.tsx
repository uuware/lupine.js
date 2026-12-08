import { View } from 'lupine.native.core';
import { ActionSheet, Button, EmptyView, Header, router, Screen, t, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Discover = () => {
  const create = async () => {
    const options = [
      { label: t('discover.note', 'New note'), value: 'note', icon: icons.pencil },
      { label: t('discover.photo', 'Take photo'), value: 'photo', icon: icons.camera },
      { label: t('discover.task', 'New task'), value: 'task', icon: icons.check },
    ];
    const v = await ActionSheet.select({ title: t('discover.title', 'Create something'), options });
    // a note: on the page of the notes (kept on the server)
    if (v === 'note') return router.push('/notes');
    if (v) Toast.success(t('discover.created', 'Created: {what}', { what: options.find((o) => o.value === v)!.label }));
  };
  return (
    <Screen header={<Header title={tr('nav.discover', 'Create')} />} testID='page-discover'>
      <View style={{ padding: 24, alignItems: 'center', gap: 16 }}>
        <EmptyView icon={icons.plus} title={tr('discover.title', 'Create something')} />
        <Button title={tr('discover.title', 'Create something')} kind='primary' icon={icons.plus} onPress={create} testID='create-button' />
      </View>
    </Screen>
  );
};
