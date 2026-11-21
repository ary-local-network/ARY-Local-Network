ALTER TABLE articles ADD COLUMN cover TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS comments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id   INTEGER NOT NULL,
  author_email TEXT NOT NULL,
  body         TEXT NOT NULL,
  created_at   INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE INDEX IF NOT EXISTS idx_comments_article ON comments(article_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_author ON comments(author_email, created_at);
