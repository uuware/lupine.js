#-- The notes of the app (api/src/service/notes-api.ts makes this table itself when it is first needed)
CREATE TABLE IF NOT EXISTS $__note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  created_at VARCHAR(20) NOT NULL
);
