CREATE TABLE IF NOT EXISTS categories (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  slug     TEXT NOT NULL UNIQUE,
  name     TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE articles ADD COLUMN category_id INTEGER;
ALTER TABLE articles ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_articles_cat ON articles(category_id);

INSERT OR IGNORE INTO categories (slug, name, position) VALUES
  ('national', 'National', 1),
  ('world', 'World', 2),
  ('business', 'Business', 3),
  ('sports', 'Sports', 4),
  ('technology', 'Technology', 5),
  ('entertainment', 'Entertainment', 6);
