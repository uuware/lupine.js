import { Platform, webEnv } from 'lupine.native.core';
import { CmsApp, setCmsServer } from 'lupine.cms';

// The site is the app: every path is a page of the CMS (made in the designer at /admin). In the browser the pages come
// from the site itself. A native app asks the server of WEB.API_BASE_URL (or lupine-template-cms-starter.WEB.API_BASE_URL) of the env file
// of its build (lupine-native --env: .env.development, .env.mobile for the apps of the stores; the key is public, it
// goes into the bundle). A debug build without it asks `npm run dev` on this computer (from the Android emulator
// 10.0.2.2); a release build without it has no server. The pages it saw are kept for when it is offline.
if (Platform.OS !== 'web') {
  const port = webEnv('API_PORT', 11080);
  const local = process.env.NODE_ENV === 'production' ? '' : `http://${Platform.OS === 'android' ? '10.0.2.2' : 'lupine-template-cms-starter.app.localhost'}:${port}`;
  const server = webEnv('API_BASE_URL', '') || local;
  if (!server) console.error('[lupine-template-cms-starter] no server: WEB.API_BASE_URL of the env file of the build (lupine-native --env=.env.mobile)');
  setCmsServer(server);
}

export const App = () => <CmsApp />;
