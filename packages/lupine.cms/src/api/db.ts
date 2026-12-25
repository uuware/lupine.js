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
//   cms_member, cms_member_session: the accounts of visitors (members.ts) and their sign-ins (the hash of the token);
//   cms_member_reset: a code by mail to set a new password (its hash)
//   cms_package, cms_package_item: packages of the design (packages.ts) and what is in each (none: the draft area)
//   cms_code_module: the code modules of devadmin, each version (code-modules.ts)
//   cms_plan: what the pages of the apps' packs ask the server for, by its id (page-plans.ts)
//   cms_change: a number for each collection (and each member's notices) that grows with every change (live.ts: pages
//   that follow their data); cms_notice: the notices of members (notices.ts); cms_comment: comments on records
//   (comments.ts); cms_history: what changed in the records of a collection with history (collections.ts);
//   cms_payment: payments asked by flows (payments.ts; the amount in cents)
//   cms_app_device: the devices that use the packs of the apps (app-packs.ts); cms_upload: the files that visitors and
//   members uploaded (uploads.ts: those that no record has go after a day)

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
  `CREATE TABLE IF NOT EXISTS $__cms_member_reset (
    member_id INTEGER NOT NULL PRIMARY KEY,
    code_hash VARCHAR(64) NOT NULL,
    expires_at BIGINT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_member_identity (
    provider VARCHAR(20) NOT NULL,
    subject VARCHAR(200) NOT NULL,
    member_id INTEGER NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (provider, subject)
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_member_identity_member ON $__cms_member_identity (member_id)',
  `CREATE TABLE IF NOT EXISTS $__cms_member_two_step (
    member_id INTEGER NOT NULL PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_push_device (
    token VARCHAR(255) NOT NULL PRIMARY KEY,
    platform VARCHAR(10) NOT NULL,
    member_id INTEGER,
    app VARCHAR(60),
    lang VARCHAR(10),
    created_at VARCHAR(30) NOT NULL,
    seen_at VARCHAR(30) NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_push_device_member ON $__cms_push_device (member_id)',
  `CREATE TABLE IF NOT EXISTS $__cms_member_code (
    target VARCHAR(80) NOT NULL PRIMARY KEY,
    code_hash VARCHAR(64) NOT NULL,
    expires_at BIGINT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_package (
    name VARCHAR(40) NOT NULL PRIMARY KEY,
    info TEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_package_item (
    kind VARCHAR(12) NOT NULL,
    name VARCHAR(90) NOT NULL,
    package VARCHAR(40) NOT NULL,
    PRIMARY KEY (kind, name)
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_code_module (
    id VARCHAR(40) NOT NULL,
    version INTEGER NOT NULL,
    def TEXT NOT NULL,
    state VARCHAR(12) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (id, version)
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_plan (
    id VARCHAR(40) NOT NULL PRIMARY KEY,
    def TEXT NOT NULL,
    lacks TEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_change (
    name VARCHAR(100) NOT NULL PRIMARY KEY,
    n BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_notice (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id VARCHAR(40) NOT NULL,
    kind VARCHAR(30),
    title VARCHAR(300) NOT NULL,
    body TEXT,
    link VARCHAR(500),
    read_at VARCHAR(30),
    created_at VARCHAR(30) NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_notice_member ON $__cms_notice (member_id, id)',
  `CREATE TABLE IF NOT EXISTS $__cms_comment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collection VARCHAR(60) NOT NULL,
    record_id BIGINT NOT NULL,
    parent_id BIGINT,
    member_id VARCHAR(40) NOT NULL,
    name VARCHAR(100) NOT NULL,
    body TEXT NOT NULL,
    rating INTEGER,
    status VARCHAR(10) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_comment_record ON $__cms_comment (collection, record_id, id)',
  `CREATE TABLE IF NOT EXISTS $__cms_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collection VARCHAR(60) NOT NULL,
    record_id BIGINT NOT NULL,
    action VARCHAR(10) NOT NULL,
    by_id VARCHAR(80),
    by_name VARCHAR(100),
    at VARCHAR(30) NOT NULL,
    changes TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_history_record ON $__cms_history (collection, record_id, id)',
  `CREATE TABLE IF NOT EXISTS $__cms_payment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token VARCHAR(64) NOT NULL UNIQUE,
    provider VARCHAR(30) NOT NULL,
    amount BIGINT NOT NULL,
    currency VARCHAR(3) NOT NULL,
    title VARCHAR(200) NOT NULL,
    status VARCHAR(10) NOT NULL,
    collection VARCHAR(60),
    record_id BIGINT,
    flow VARCHAR(100),
    back VARCHAR(500),
    member_id VARCHAR(40),
    provider_ref VARCHAR(120),
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    paid_at VARCHAR(30)
  )`,
  'CREATE INDEX IF NOT EXISTS $__cms_payment_record ON $__cms_payment (collection, record_id)',
  `CREATE TABLE IF NOT EXISTS $__cms_app_device (
    app VARCHAR(60) NOT NULL,
    device VARCHAR(64) NOT NULL,
    version INTEGER NOT NULL,
    cannot INTEGER NOT NULL DEFAULT 0,
    preview INTEGER NOT NULL DEFAULT 0,
    seen_at BIGINT NOT NULL,
    PRIMARY KEY (app, device)
  )`,
  `CREATE TABLE IF NOT EXISTS $__cms_upload (
    name VARCHAR(100) NOT NULL PRIMARY KEY,
    by_id VARCHAR(80) NOT NULL,
    size BIGINT NOT NULL,
    created_at VARCHAR(30) NOT NULL
  )`,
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
  `CREATE TABLE IF NOT EXISTS $__cms_member_reset (
    member_id BIGINT NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    expires_at BIGINT NOT NULL,
    tries INT NOT NULL DEFAULT 0,
    PRIMARY KEY (member_id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_member_identity (
    provider VARCHAR(20) NOT NULL,
    subject VARCHAR(200) NOT NULL,
    member_id BIGINT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (provider, subject),
    KEY $__cms_member_identity_member (member_id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_member_two_step (
    member_id BIGINT NOT NULL,
    data TEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (member_id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_push_device (
    token VARCHAR(255) NOT NULL,
    platform VARCHAR(10) NOT NULL,
    member_id BIGINT,
    app VARCHAR(60),
    lang VARCHAR(10),
    created_at VARCHAR(30) NOT NULL,
    seen_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (token),
    KEY $__cms_push_device_member (member_id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_member_code (
    target VARCHAR(80) NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    expires_at BIGINT NOT NULL,
    tries INT NOT NULL DEFAULT 0,
    PRIMARY KEY (target)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_package (
    name VARCHAR(40) NOT NULL,
    info TEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    updated_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (name)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_package_item (
    kind VARCHAR(12) NOT NULL,
    name VARCHAR(90) NOT NULL,
    package VARCHAR(40) NOT NULL,
    PRIMARY KEY (kind, name)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_code_module (
    id VARCHAR(40) NOT NULL,
    version INT NOT NULL,
    def MEDIUMTEXT NOT NULL,
    state VARCHAR(12) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    PRIMARY KEY (id, version)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_plan (
    id VARCHAR(40) NOT NULL,
    def MEDIUMTEXT NOT NULL,
    lacks TEXT NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_change (
    name VARCHAR(100) NOT NULL,
    n BIGINT NOT NULL,
    PRIMARY KEY (name)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_notice (
    id BIGINT NOT NULL AUTO_INCREMENT,
    member_id VARCHAR(40) NOT NULL,
    kind VARCHAR(30),
    title VARCHAR(300) NOT NULL,
    body TEXT,
    link VARCHAR(500),
    read_at VARCHAR(30),
    created_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id),
    KEY $__cms_notice_member (member_id, id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_comment (
    id BIGINT NOT NULL AUTO_INCREMENT,
    collection VARCHAR(60) NOT NULL,
    record_id BIGINT NOT NULL,
    parent_id BIGINT,
    member_id VARCHAR(40) NOT NULL,
    name VARCHAR(100) NOT NULL,
    body TEXT NOT NULL,
    rating INT,
    status VARCHAR(10) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id),
    KEY $__cms_comment_record (collection, record_id, id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_history (
    id BIGINT NOT NULL AUTO_INCREMENT,
    collection VARCHAR(60) NOT NULL,
    record_id BIGINT NOT NULL,
    action VARCHAR(10) NOT NULL,
    by_id VARCHAR(80),
    by_name VARCHAR(100),
    at VARCHAR(30) NOT NULL,
    changes MEDIUMTEXT,
    PRIMARY KEY (id),
    KEY $__cms_history_record (collection, record_id, id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_payment (
    id BIGINT NOT NULL AUTO_INCREMENT,
    token VARCHAR(64) NOT NULL,
    provider VARCHAR(30) NOT NULL,
    amount BIGINT NOT NULL,
    currency VARCHAR(3) NOT NULL,
    title VARCHAR(200) NOT NULL,
    status VARCHAR(10) NOT NULL,
    collection VARCHAR(60),
    record_id BIGINT,
    flow VARCHAR(100),
    back VARCHAR(500),
    member_id VARCHAR(40),
    provider_ref VARCHAR(120),
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    paid_at VARCHAR(30),
    PRIMARY KEY (id),
    UNIQUE KEY $__cms_payment_token (token),
    KEY $__cms_payment_record (collection, record_id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_app_device (
    app VARCHAR(60) NOT NULL,
    device VARCHAR(64) NOT NULL,
    version INTEGER NOT NULL,
    cannot INTEGER NOT NULL DEFAULT 0,
    preview INTEGER NOT NULL DEFAULT 0,
    seen_at BIGINT NOT NULL,
    PRIMARY KEY (app, device)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__cms_upload (
    name VARCHAR(100) NOT NULL PRIMARY KEY,
    by_id VARCHAR(80) NOT NULL,
    size BIGINT NOT NULL,
    created_at VARCHAR(30) NOT NULL
  ) DEFAULT CHARSET=utf8mb4`,
];

/** PostgreSQL: the statements of SQLite with its types (whole numbers BIGINT: times in milliseconds fit) */
const POSTGRES = SQLITE.map((sql) =>
  sql
    .replace(/\bINTEGER PRIMARY KEY AUTOINCREMENT\b/g, 'BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY')
    .replace(/\bINTEGER\b/g, 'BIGINT')
    .replace(/\bREAL\b/g, 'DOUBLE PRECISION')
    .replace(/\bBLOB\b/g, 'BYTEA')
);

/** the tables made, per database (an app has one; tests open several) */
const ready = new WeakMap<Db, Promise<void>>();

/** The database, with the tables (sqlite, mysql, postgres). Other databases (sqlserver, oracle): make the tables yourself (the same columns). */
export const db = async (): Promise<Db> => {
  const d = apiCache.getDb();
  let made = ready.get(d);
  if (!made) {
    const list = d.type === 'sqlite' ? SQLITE : d.type === 'mysql' || d.type === 'mariadb' ? MYSQL : d.type === 'postgres' ? POSTGRES : [];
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
