import { DbConfig } from './db-config';

export type HostToPathProps = {
  hosts: string[];
  /** more hosts whose pages may call the API of the app with cookies (CORS_HOSTS:<app>): a name, or '*.example.com' */
  corsHosts?: string[];
  // path: string;
  webPath: string;
  dataPath: string;
  apiPath: string;
  appName: string;
  dbConfig: DbConfig;
};
