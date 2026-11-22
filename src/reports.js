import { html, redirect, notFound, sameOrigin, esc } from "./util.js";
import { doc } from "./pages.js";

const fmt = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export async function reportsPage(env, newsUrl) {
  const { results } = await env.DB
    .prepare(
      `SELECT c.id, c.body, c.created_at,
              COALESCE(NULLIF(u.display_name,''), NULLIF(u.name,''), 'Reader') AS author,
              a.title, a.slug, COUNT(r.id) AS n, MAX(r.created_at) AS last_at
       FROM comment_reports r
       JOIN comments c ON c.id = r.comment_id
       JOIN articles a ON a.id = c.article_id
       LEFT JOIN users u ON u.email = c.author_email
       WHERE r.status = 'open'
       GROUP BY c.id ORDER BY n DESC, last_at DESC LIMIT 100`
    )
    .all();

  const rows = results
    .map(
      (r) => `<tr>
      <td dir="auto" style="white-space:normal;min-width:260px;line-height:1.5">${esc(r.body.slice(0, 400))}</td>
      <td>${esc(r.author)}<div class="dim">${fmt(r.created_at)}</div></td>
      <td>${r.n}</td>
      <td dir="auto" style="white-space:normal"><a href="${esc(newsUrl)}/a/${esc(r.slug)}#comments">${esc(r.title)}</a></td>
      <td><form method="post" action="/reports/delete" class="inl"><input type="hidden" name="id" value="${r.id}"><button class="danger">Delete comment</button></form>
          <form method="post" action="/reports/dismiss" class="inl"><input type="hidden" name="id" value="${r.id}"><button>Dismiss</button></form></td></tr>`
    )
    .join("");

  return html(
    doc("Reports", `<div class="wrap">
<div class="top"><h2>Reported comments</h2><div class="dim"><a href="/">&larr; All stories</a></div></div>
<div class="tablewrap"><table><tr><th>Comment</th><th>Author</th><th>Reports</th><th>Story</th><th></th></tr>
${rows || `<tr><td colspan="5" class="dim">Nothing reported. All clear.</td></tr>`}</table></div>
<p class="dim" style="margin-top:12px;font-size:.85rem">Dismiss keeps the comment and clears its reports. Delete removes it for good.</p></div>`)
  );
}

export async function reportsAction(request, url, env) {
  if (!sameOrigin(request, url)) return notFound();
  const id = parseInt(String((await request.formData()).get("id") || ""), 10) || 0;
  if (id) {
    if (url.pathname === "/reports/delete") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM comment_reports WHERE comment_id = ?").bind(id),
        env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(id),
      ]);
    } else if (url.pathname === "/reports/dismiss") {
      await env.DB
        .prepare("UPDATE comment_reports SET status = 'dismissed' WHERE comment_id = ? AND status = 'open'")
        .bind(id).run();
    }
  }
  return redirect("/reports");
}
