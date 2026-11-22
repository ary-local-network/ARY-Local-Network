UPDATE articles SET category_id = NULL
  WHERE category_id = (SELECT id FROM categories WHERE slug = 'pakistan');
DELETE FROM categories WHERE slug = 'pakistan';

-- editor feedback
ALTER TABLE articles ADD COLUMN review_note TEXT NOT NULL DEFAULT '';
ALTER TABLE articles ADD COLUMN review_by TEXT;

-- comment reports
CREATE TABLE IF NOT EXISTS comment_reports (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id     INTEGER NOT NULL,
  reporter_email TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed')),
  created_at     INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  UNIQUE (comment_id, reporter_email)
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON comment_reports(status, comment_id);
