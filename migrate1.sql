CREATE TABLE users_new (
  email      TEXT PRIMARY KEY,
  name       TEXT NOT NULL DEFAULT '',
  role       TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin','manager','editor','journalist','viewer')),
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','blocked')),
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  last_login INTEGER
);
INSERT INTO users_new (email, name, role, created_at, last_login)
  SELECT email, name, role, created_at, last_login FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_status ON users(status);
