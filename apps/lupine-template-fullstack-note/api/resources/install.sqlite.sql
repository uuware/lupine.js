#-- The tables of the app. api/src/service/db.ts makes them itself when they are first needed, so this file is only
#-- for a database made by hand. $__ is the prefix of the tables (DB_TABLE_PREFIX of .env, tbl_ by default).

#-- the accounts: password is a salted scrypt hash (scrypt$<salt>$<hash>), username is in lower case
CREATE TABLE IF NOT EXISTS $__account (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username VARCHAR(50) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  created_at VARCHAR(30) NOT NULL
);

#-- the notes: account_id is the id of $__account; the times are ISO (UTC)
CREATE TABLE IF NOT EXISTS $__user_note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL
);
CREATE INDEX IF NOT EXISTS $__user_note_account ON $__user_note (account_id, id);

#-- failed sign-ins of a user name (the brake), for any name: last_at is in milliseconds
CREATE TABLE IF NOT EXISTS $__login_failure (
  username VARCHAR(50) NOT NULL PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  last_at BIGINT NOT NULL DEFAULT 0
);
