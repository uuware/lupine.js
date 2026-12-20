import { Db, DbHelper } from 'lupine.api';

/**
 * A database for a test: SQLite in memory. With CMS_TEST_PG=postgres://user:password@host:port/database, a new schema
 * of that PostgreSQL each time instead (the same tests on PostgreSQL; the schemas stay: use a database for tests).
 */
export const testDb = async (tablePrefix: string): Promise<Db> => {
  const url = process.env['CMS_TEST_PG'];
  const base = DbHelper.getDefaultDbConfig();
  if (!url) return DbHelper.createInstance({ ...base, type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix });
  const schema = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = await DbHelper.createInstance({ ...base, type: 'postgres', poolMax: 1, postgresConfig: { connectionString: url } });
  try {
    await admin.execute(`CREATE SCHEMA ${schema}`);
  } finally {
    await admin.close();
  }
  return DbHelper.createInstance({ ...base, type: 'postgres', tablePrefix, poolMax: 3, postgresConfig: { connectionString: url, schema } });
};
