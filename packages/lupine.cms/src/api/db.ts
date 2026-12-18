import { apiCache, Db } from 'lupine.api';

// The tables of the CMS, made when they are first needed, in the database of the app (sqlite by default; DB_TYPE of
// .env). $__ is the prefix of the tables (DB_TABLE_PREFIX).
//   cms_page: a page, frame or global block: the draft (being edited) and what visitors see (published), as JSON
//   cms_revision: earlier versions of a document (each publish, and saves at most every 10 minutes)
//   cms_setting: the site (languages, texts, colors, the default frame) and the version of what is published
//   cms_schedule: publishing (a copy of the draft) or taking a page offline at a time
//   cms_collection: the collections that editors made (their fields and rules); each has its table $__c_<name>
//   cms_flow, cms_flow_version: flows (the latest) and each version saved (a run names the version it ran)
//   cms_flow_run: the log of runs (each step: what it gave, its error; secrets hidden)
//   cms_flow_job: runs for later (after a record was written, at a time), tried again when a step allows it
//   cms_member, cms_member_session: the accounts of visitors (members.ts) and their sign-ins (the hash of the token)

const SQLITE = [
  `CREATE TABLE IF NOT EXISTS $__cms_page (
    id VARCHAR(90) NOT NULL PRIMARY KEY,
    kind VARCHAR(10) NOT NULL,
    path VARCHAR(200) NOT NULL,
    title VARCHAR(200) NOT NULL,
    draft TEXT NOT NULL,
    published TEXT,
    rev INTEGER NOT NULL,
    pub_rev INTEGER NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL,
    published_at VARCHAR(30) NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_page_kind ON $__cms_page (kind)',
  `CREATE TABLE IF NOT EXISTS $__cms_revision (
    page_id VARCHAR(90) NOT NULL,
    rev INTEGER NOT NULL,
    doc TEXT NOT NULL,
    published INTEGER NOT NULL,
    note VARCHAR(200) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (page_id, rev)
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_setting (
    name VARCHAR(80) NOT NULL PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_schedule (
    page_id VARCHAR(90) NOT NULL,
    action VARCHAR(10) NOT NULL,
    at VARCHAR(30) NOT NULL,
    rev INTEGER NOT NULL,
    doc TEXT,
    note VARCHAR(200) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (page_id, action)
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_collection (
    name VARCHAR(40) NOT NULL PRIMARY KEY,
    def TEXT NOT NULL,
    rev INTEGER NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_flow (
    name VARCHAR(60) NOT NULL PRIMARY KEY,
    def TEXT NOT NULL,
    version INTEGER NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_flow_version (
    name VARCHAR(60) NOT NULL,
    version INTEGER NOT NULL,
    def TEXT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (name, version)
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_flow_run (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    flow VARCHAR(60) NOT NULL,
    version INTEGER NOT NULL,
    trig VARCHAR(20) NOT NULL,
    mode VARCHAR(10) NOT NULL,
    status VARCHAR(10) NOT NULL,
    started_at VARCHAR(30) NOT NULL,
    ms INTEGER NOT NULL,
    who VARCHAR(80) NOT NULL,
    input TEXT,
    steps TEXT,
    error TEXT,
    job_id INTEGER
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_flow_run_flow ON $__cms_flow_run (flow, id)',
  `CREATE TABLE IF NOT EXISTS $__cms_flow_job (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    flow VARCHAR(60) NOT NULL,
    version INTEGER NOT NULL,
    trig VARCHAR(20) NOT NULL,
    input TEXT,
    ctx TEXT,
    state TEXT,
    status VARCHAR(10) NOT NULL,
    attempts INTEGER NOT NULL,
    run_at VARCHAR(30) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    error TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_flow_job_due ON $__cms_flow_job (status, run_at)',
  `CREATE TABLE IF NOT EXISTS $__cms_member (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email VARCHAR(200) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    password VARCHAR(200) NOT NULL,
    roles VARCHAR(200) NOT NULL,
    status VARCHAR(10) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    last_login VARCHAR(30)
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_member_session (
    token_hash VARCHAR(64) NOT NULL PRIMARY KEY,
    member_id INTEGER NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    last_seen VARCHAR(30) NOT NULL,
    expires_at BIGINT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_member_session_member ON $__cms_member_session (member_id)',
];

const MYSQL = [
  `CREATE TABLE IF NOT EXISTS $__cms_page (
    id VARCHAR(90) NOT NULL,
    kind VARCHAR(10) NOT NULL,
    path VARCHAR(200) NOT NULL,
    title VARCHAR(200) NOT NULL,
    draft MEDIUMTEXT NOT NULL,
    published MEDIUMTEXT,
    rev INTEGER NOT NULL,
    pub_rev INTEGER NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL,
    published_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id),
    KEY $__cms_page_kind (kind)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_revision (
    page_id VARCHAR(90) NOT NULL,
    rev INTEGER NOT NULL,
    doc MEDIUMTEXT NOT NULL,
    published INTEGER NOT NULL,
    note VARCHAR(200) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (page_id, rev)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_setting (
    name VARCHAR(80) NOT NULL,
    value MEDIUMTEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (name)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_schedule (
    page_id VARCHAR(90) NOT NULL,
    action VARCHAR(10) NOT NULL,
    at VARCHAR(30) NOT NULL,
    rev INTEGER NOT NULL,
    doc MEDIUMTEXT,
    note VARCHAR(200) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (page_id, action)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_collection (
    name VARCHAR(40) NOT NULL,
    def MEDIUMTEXT NOT NULL,
    rev INTEGER NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (name)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_flow (
    name VARCHAR(60) NOT NULL,
    def MEDIUMTEXT NOT NULL,
    version INTEGER NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (name)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_flow_version (
    name VARCHAR(60) NOT NULL,
    version INTEGER NOT NULL,
    def MEDIUMTEXT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (name, version)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_flow_run (
    id BIGINT NOT NULL AUTO_INCREMENT,
    flow VARCHAR(60) NOT NULL,
    version INTEGER NOT NULL,
    trig VARCHAR(20) NOT NULL,
    mode VARCHAR(10) NOT NULL,
    status VARCHAR(10) NOT NULL,
    started_at VARCHAR(30) NOT NULL,
    ms INTEGER NOT NULL,
    who VARCHAR(80) NOT NULL,
    input MEDIUMTEXT,
    steps MEDIUMTEXT,
    error TEXT,
    job_id BIGINT,
    PRIMARY KEY (id),
    KEY $__cms_flow_run_flow (flow, id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_flow_job (
    id BIGINT NOT NULL AUTO_INCREMENT,
    flow VARCHAR(60) NOT NULL,
    version INTEGER NOT NULL,
    trig VARCHAR(20) NOT NULL,
    input MEDIUMTEXT,
    ctx MEDIUMTEXT,
    state MEDIUMTEXT,
    status VARCHAR(10) NOT NULL,
    attempts INTEGER NOT NULL,
    run_at VARCHAR(30) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    error TEXT,
    PRIMARY KEY (id),
    KEY $__cms_flow_job_due (status, run_at)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_member (
    id BIGINT NOT NULL AUTO_INCREMENT,
    email VARCHAR(200) NOT NULL,
    name VARCHAR(100) NOT NULL,
    password VARCHAR(200) NOT NULL,
    roles VARCHAR(200) NOT NULL,
    status VARCHAR(10) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    last_login VARCHAR(30),
    PRIMARY KEY (id),
    UNIQUE KEY $__cms_member_email (email)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_member_session (
    token_hash VARCHAR(64) NOT NULL,
    member_id BIGINT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    last_seen VARCHAR(30) NOT NULL,
    expires_at BIGINT NOT NULL,
    PRIMARY KEY (token_hash),
    KEY $__cms_member_session_member (member_id)
  ) DEFAULT CHARSET=utf8mb4`,
];

/** the tables made, per database (an app has one; tests open several) */
const ready = new WeakMap<Db, Promise<void>>();

/** The database, with the tables. Other databases (sqlserver, oracle): make the tables yourself (the same columns). */
export const db = async (): Promise<Db> => {
  const d = apiCache.getDb();
  let made = ready.get(d);
  if (!made) {
    const list = d.type === 'sqlite' ? SQLITE : d.type === 'mysql' || d.type === 'mariadb' ? MYSQL : [];
    made = (async () => {
      for (const sql of list) await d.execute(sql);
    })();
    ready.set(d, made);
    made.catch(() => ready.delete(d));
  }
  await made;
  return d;
};

/** rows changed by an UPDATE / DELETE */
export const changed = (result: any): number => Number(result?.[0]?.affectedRows ?? result?.[0]?.changes ?? result?.affectedRows ?? 0);

export const now = () => new Date().toISOString();

/**
 * Work that only one process of the server may do (they start together and may all find a new, empty site): the first
 * to claim the name does it; the others wait for it (a minute at most) and get null, as do all later calls once it is
 * done. A claim left by a process that stopped is taken over after two minutes; when the work fails, the claim is
 * given back, so that a later call tries again.
 */
export const onceAcrossProcesses = async <T,>(name: string, work: () => Promise<T>): Promise<T | null> => {
  const d = await db();
  const key = `once:${name}`;
  const claim = () =>
    d.insertObject('$__cms_setting', { name: key, value: 'busy', updated_at: now() }).then(
      () => true,
      () => false,
    );
  for (let i = 0; ; i++) {
    if (i > 300) return null;
    const row = await d.selectOneRow<{ value: string; updated_at: string }>('$__cms_setting', ['value', 'updated_at'], { name: key });
    if (!row) {
      if (await claim()) break;
      continue; // claimed by another just now
    }
    if (row.value === 'done') return null;
    if (Date.now() - Date.parse(row.updated_at) > 120000) {
      await d.execute('DELETE FROM $__cms_setting WHERE name = ? AND updated_at = ?', [key, row.updated_at]);
      continue;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  // still at it (a long import): the claim stays fresh
  const alive = setInterval(() => void d.execute('UPDATE $__cms_setting SET updated_at = ? WHERE name = ?', [now(), key]).catch(() => undefined), 30000);
  try {
    const result = await work();
    await d.execute('UPDATE $__cms_setting SET value = ?, updated_at = ? WHERE name = ?', ['done', now(), key]);
    return result;
  } catch (e) {
    await d.execute('DELETE FROM $__cms_setting WHERE name = ?', [key]).catch(() => undefined);
    throw e;
  } finally {
    clearInterval(alive);
  }
};
