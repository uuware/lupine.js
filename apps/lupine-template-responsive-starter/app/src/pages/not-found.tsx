import { EmptyView, router, Screen, t, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

/** An address that the app doesn't know (on the web the server answers 404). */
export const NotFound = () => (
  <Screen title='404' onBack={() => void router.back()} testID='page-not-found'>
    <EmptyView icon={icons.search} title={tr('notFound.title', 'Page not found')} action={() => t('nav.notes', 'Notes')} onAction={() => router.navigate('/')} />
  </Screen>
);
