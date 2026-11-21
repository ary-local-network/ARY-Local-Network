ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN handle TEXT;
ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN avatar TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN contact_enabled INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_handle ON users(handle);

ALTER TABLE articles ADD COLUMN edited_by TEXT;

CREATE TABLE IF NOT EXISTS view_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id INTEGER NOT NULL,
  vid        TEXT NOT NULL,
  at         INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  secs       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_views_article ON view_events(article_id);

CREATE TABLE IF NOT EXISTS links (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL UNIQUE,
  article_id INTEGER NOT NULL,
  label      TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS link_clicks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  link_id    INTEGER NOT NULL,
  at         INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  vid        TEXT NOT NULL,
  fp         TEXT NOT NULL,
  user_email TEXT,
  country    TEXT NOT NULL DEFAULT '',
  device     TEXT NOT NULL DEFAULT '',
  browser    TEXT NOT NULL DEFAULT '',
  os         TEXT NOT NULL DEFAULT '',
  referrer   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_clicks_link ON link_clicks(link_id, at);

CREATE TABLE IF NOT EXISTS contact_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  from_email TEXT NOT NULL,
  to_email   TEXT NOT NULL,
  at         INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE INDEX IF NOT EXISTS idx_contact_from ON contact_log(from_email, at);
