CREATE TABLE IF NOT EXISTS mail_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sent_by    TEXT NOT NULL,
  audience   TEXT NOT NULL,
  recipients INTEGER NOT NULL DEFAULT 0,
  subject    TEXT NOT NULL,
  status     TEXT NOT NULL,
  at         INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE INDEX IF NOT EXISTS idx_mail_log_at ON mail_log(at);
