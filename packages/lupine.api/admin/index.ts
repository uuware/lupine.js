// the primitives of lupine.native.core in the pages of the admin (its questions, messages, the components page)
import 'lupine.native.core/web';

export * from './admin-css';
export * from './admin-db';
export * from './admin-frame';
export * from './admin-frame-helper';
export * from './admin-index';
export * from './admin-login';
export * from './admin-release';
export * from './admin-tokens';
export * from './admin-performance';
export * from './cms/render-page';
export * from './cms/register-page';

export * from './admin-setting-web';
export * from './admin-setting-api';
export * from './service';

// the parts of the admin, for pages of the apps
export * as adminUi from './ui/admin-ui';
export { LogViewer } from './ui/log-viewer';
