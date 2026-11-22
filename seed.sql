INSERT OR IGNORE INTO categories (slug, name, position) VALUES
  ('politics', 'Politics', 7),
  ('health', 'Health', 8),
  ('science', 'Science', 9),
  ('opinion', 'Opinion', 10);

INSERT OR IGNORE INTO articles
  (slug, title, summary, body, author_email, status, published_at, published_by, category_id, featured)
VALUES
('seed0001',
 'Welcome to ARY News',
 'A newsroom platform built as a semester project. Here is what it does and how to find your way around.',
 'ARY News is a small newsroom platform. Journalists draft stories, editors review and publish them, and readers can comment and follow the writers they like.

## For readers

You can read everything without an account. Sign in with Google to comment on stories, report comments that break the rules, or send a message to a journalist from their profile page.

## For the newsroom

Journalists write drafts in the Studio, add a cover image and photos, and submit them for review. Editors polish the story, send it back with a note if it needs work, and publish it when it is ready.

> Every published story shows who wrote it and who edited it.',
 'ary.local.network@gmail.com', 'published', strftime('%s','now') - 18000, 'ary.local.network@gmail.com',
 (SELECT id FROM categories WHERE slug = 'technology'), 1),

('seed0002',
 'From draft to front page: how publishing works here',
 'Three steps take a story from a journalist''s draft to the home page.',
 'Every story starts as a draft that only its author and the editors can see.

- The journalist writes the story and submits it for review.
- An editor reads it, fixes what needs fixing, and either publishes it or sends it back with a note.
- Once published, the story appears on the home page and in its section.

Editors can also feature one story at a time at the top of the home page.',
 'ary.local.network@gmail.com', 'published', strftime('%s','now') - 14400, 'ary.local.network@gmail.com',
 (SELECT id FROM categories WHERE slug = 'technology'), 0),

('seed0003',
 'Formatting a story in the Studio',
 'A few simple conventions cover headings, emphasis, links, quotes and photos.',
 'The Studio editor uses a few simple conventions, and the Preview button shows the result as you type.

- Start a line with one or two hash marks to make a heading or a subheading.
- Wrap a word in double asterisks for bold, or in single asterisks for italics.
- Write a link as the text in square brackets followed by the address in round brackets.
- Start a line with a greater-than sign to make a quote.
- Leave a blank line between paragraphs.

Photos can be added anywhere in the story with the Insert image button, and each one can carry a caption.',
 'ary.local.network@gmail.com', 'published', strftime('%s','now') - 10800, 'ary.local.network@gmail.com',
 (SELECT id FROM categories WHERE slug = 'technology'), 0),

('seed0004',
 'Join the conversation: how comments work',
 'Comments are open to every signed-in reader, and reported comments go to an editor queue.',
 'Comments are open to every signed-in reader. Write what you think, keep it civil, and stay on topic.

If a comment crosses the line, use the Report link next to it. Editors see reported comments in a queue and can dismiss the report or remove the comment. Accounts that repeatedly break the rules can be blocked.

You can also write to a journalist directly from their profile page. Your message is emailed to them, and they can reply from their own inbox.',
 'ary.local.network@gmail.com', 'published', strftime('%s','now') - 7200, 'ary.local.network@gmail.com',
 (SELECT id FROM categories WHERE slug = 'opinion'), 0),

('seed0005',
 'Share a story and see who read it',
 'Share buttons and tracked links help a newsroom learn which channels bring readers.',
 'Every story has share buttons for WhatsApp, X and Facebook, and the link preview shows the headline, summary and cover image.

Journalists and editors can also create tracked share links for a published story. Each link counts how many devices opened it, so a team can see which channel actually brings readers.

The Privacy page lists exactly what is recorded when a tracked link is opened.',
 'ary.local.network@gmail.com', 'published', strftime('%s','now') - 3600, 'ary.local.network@gmail.com',
 (SELECT id FROM categories WHERE slug = 'technology'), 0);
