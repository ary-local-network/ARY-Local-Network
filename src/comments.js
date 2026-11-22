import { redirect, notFound, sameOrigin } from "./util.js";
import { atLeast } from "./roles.js";

// Only reached for POSTs. `user` is null for signed-out and blocked users.
export async function commentRoute(request, url, env, user) {
  if (!sameOrigin(request, url)) return notFound();
  if (!user) return redirect("/login");

  const post = url.pathname.match(/^\/a\/([a-z0-9-]{1,80})\/comment$/);
  if (post) {
    const back = `/a/${post[1]}`;
    const body = String((await request.formData()).get("body") || "").trim().slice(0, 2000);
    if (!body) return redirect(`${back}#comments`);

    const a = await env.DB
      .prepare("SELECT id FROM articles WHERE slug = ? AND status = 'published'")
      .bind(post[1]).first();
    if (!a) return notFound();

    // rate limit: 3 comments per minute per user
    const recent = await env.DB
      .prepare("SELECT COUNT(*) AS n FROM comments WHERE author_email = ? AND created_at > strftime('%s','now') - 60")
      .bind(user.email).first();
    if (recent.n >= 3) return redirect(`${back}?c=slow#comments`);

    await env.DB
      .prepare("INSERT INTO comments (article_id, author_email, body) VALUES (?,?,?)")
      .bind(a.id, user.email, body).run();
    return redirect(`${back}#comments`);
  }

  const rep = url.pathname.match(/^\/c\/(\d+)\/report$/);
  if (rep) {
    const c = await env.DB
      .prepare("SELECT c.id, c.author_email, a.slug FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.id = ? AND a.status = 'published'")
      .bind(Number(rep[1])).first();
    if (!c) return notFound();
    if (c.author_email !== user.email) {
      // max 10 reports per hour per user; one report per comment per user
      const recent = await env.DB
        .prepare("SELECT COUNT(*) AS n FROM comment_reports WHERE reporter_email = ? AND created_at > strftime('%s','now') - 3600")
        .bind(user.email).first();
      if (recent.n < 10) {
        await env.DB
          .prepare("INSERT OR IGNORE INTO comment_reports (comment_id, reporter_email) VALUES (?, ?)")
          .bind(c.id, user.email).run();
      }
    }
    return redirect(`/a/${c.slug}?r=1#comments`);
  }

  const del = url.pathname.match(/^\/c\/(\d+)\/delete$/);
  if (del) {
    const c = await env.DB
      .prepare("SELECT c.id, c.author_email, a.slug FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.id = ?")
      .bind(Number(del[1])).first();
    if (!c) return notFound();
    if (c.author_email === user.email || atLeast(user, "editor")) {
      await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(c.id).run();
    }
    return redirect(`/a/${c.slug}#comments`);
  }

  return notFound();
}