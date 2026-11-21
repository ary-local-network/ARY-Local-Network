import { html, redirect, notFound, sameOrigin, esc } from "./util.js";
import { doc } from "./pages.js";
import { LABEL, STATUSES, makeSlug, isEditor, canView, canEdit, canDelete, actionsFor } from "./content.js";

const X = `<style>
.wrap textarea{width:100%;font:inherit;font-size:1rem;background:#15151c;color:#fff;border:1px solid #33333f;border-radius:6px;padding:10px;line-height:1.6}
.wrap input.t{width:100%;font-size:1.2rem;padding:10px}
.field{margin-bottom:18px}.field label{display:block;color:#9ca3af;font-size:.85rem;margin-bottom:6px}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.s-draft{color:#9ca3af;border-color:#374151}.s-in_review{color:#fcd34d;border-color:#78350f}.s-published{color:#86efac;border-color:#14532d}
.ro{white-space:pre-wrap;line-height:1.6}
a.row{color:#fff;text-decoration:none}
</style>`;

const fmt = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") : "");

const fields = (form) => ({
  title: String(form.get("title") || "").trim().slice(0, 200) || "Untitled",
  summary: String(form.get("summary") || "").trim().slice(0, 400),
  body: String(form.get("body") || "").slice(0, 50000),
});

function listView(me, rows, status, newsUrl) {
  const ed = isEditor(me);
  const chip = (label, v) =>
    `<a class="chip${status === v ? " on" : ""}" href="${v ? `?status=${v}` : "?"}">${label}</a>`;
  const trs = rows
    .map(
      (r) => `<tr><td><a class="row" dir="auto" href="/edit/${r.id}">${esc(r.title)}</a></td>
      ${ed ? `<td class="dim">${esc(r.author_name || r.author_email)}</td>` : ""}
      <td><span class="badge s-${r.status}">${LABEL[r.status]}</span></td>
      <td class="dim">${fmt(r.updated_at)} UTC</td></tr>`
    )
    .join("");
  return doc("Studio", `${X}<div class="wrap">
<div class="top"><h2>Studio &middot; ${ed ? "All stories" : "My drafts"}</h2>
 <div class="dim"><a href="${newsUrl}">Site</a> &nbsp; ${esc(me.email)} (${esc(me.role)}) &nbsp;
 <form method="post" action="/logout" style="display:inline"><button class="link">Sign out</button></form></div></div>
<div class="actions" style="margin:0 0 12px"><a href="/new"><button type="button">+ New draft</button></a></div>
${ed ? `<div class="chips">${chip("All", "")}${STATUSES.map((s) => chip(LABEL[s], s)).join("")}</div>` : ""}
<div class="tablewrap"><table><tr><th>Title</th>${ed ? "<th>Author</th>" : ""}<th>Status</th><th>Updated</th></tr>
${trs || `<tr><td colspan="4" class="dim">Nothing here yet.</td></tr>`}</table></div></div>`);
}

function editorView(me, a, newsUrl) {
  const isNew = !a;
  const editable = isNew || canEdit(me, a);
  const acts = isNew ? [] : actionsFor(me, a);
  const v = a || { title: "", summary: "", body: "" };

  const content = editable
    ? `<div class="field"><label>Title</label><input class="t" dir="auto" name="title" maxlength="200" value="${esc(v.title)}" required></div>
       <div class="field"><label>Summary (shown on the front page)</label><textarea dir="auto" name="summary" rows="2" maxlength="400">${esc(v.summary)}</textarea></div>
       <div class="field"><label>Story (blank line = new paragraph)</label><textarea dir="auto" name="body" rows="18" maxlength="50000">${esc(v.body)}</textarea></div>`
    : `<h2 dir="auto">${esc(v.title)}</h2><p class="dim ro" dir="auto" style="margin:12px 0">${esc(v.summary)}</p><div class="ro" dir="auto">${esc(v.body)}</div>
       <p class="dim" style="margin-top:16px">This story is locked for you in its current status.</p>`;

  const buttons =
    (editable ? `<button name="do" value="save">Save</button>` : "") +
    acts.map(([k, l]) => `<button name="do" value="${k}"${k === "publish" ? "" : ""}>${esc(l)}</button>`).join("") +
    (!isNew && canDelete(me, a) ? `<button class="danger" name="do" value="delete">Delete</button>` : "");

  return doc("Studio", `${X}<div class="wrap" style="max-width:820px">
<div class="top"><h2>${isNew ? "New draft" : "Edit"} ${a ? `<span class="badge s-${a.status}">${LABEL[a.status]}</span>` : ""}</h2>
 <div class="dim"><a href="/">&larr; All stories</a>${a && a.status === "published" ? ` &nbsp; <a href="${newsUrl}/a/${esc(a.slug)}">View live</a>` : ""}</div></div>
<form method="post" action="${isNew ? "/new" : `/edit/${a.id}`}">${content}<div class="actions">${buttons}</div></form></div>`);
}

export async function studioRoute(request, url, env, me, newsUrl) {
  const path = url.pathname;
  const method = request.method;

  if (path === "/" && method === "GET") {
    const sp = url.searchParams.get("status");
    const status = isEditor(me) && STATUSES.includes(sp) ? sp : "";
    const where = [];
    const args = [];
    if (!isEditor(me)) { where.push("a.author_email = ?"); args.push(me.email); }
    if (status) { where.push("a.status = ?"); args.push(status); }
    const { results } = await env.DB
      .prepare(
        `SELECT a.id, a.title, a.status, a.updated_at, a.author_email, u.name AS author_name
         FROM articles a LEFT JOIN users u ON u.email = a.author_email
         ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY a.updated_at DESC LIMIT 100`
      )
      .bind(...args)
      .all();
    return html(listView(me, results, status, newsUrl));
  }

  if (path === "/new") {
    if (method === "GET") return html(editorView(me, null, newsUrl));
    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const f = fields(await request.formData());
      const r = await env.DB
        .prepare("INSERT INTO articles (slug, title, summary, body, author_email) VALUES (?,?,?,?,?)")
        .bind(makeSlug(f.title), f.title, f.summary, f.body, me.email)
        .run();
      return redirect(`/edit/${r.meta.last_row_id}`);
    }
  }

  const m = path.match(/^\/edit\/(\d+)$/);
  if (m) {
    const a = await env.DB.prepare("SELECT * FROM articles WHERE id = ?").bind(Number(m[1])).first();
    if (!a || !canView(me, a)) return notFound();

    if (method === "GET") return html(editorView(me, a, newsUrl));

    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const form = await request.formData();
      const act = String(form.get("do") || "save");

      if (act === "delete") {
        if (canDelete(me, a)) await env.DB.prepare("DELETE FROM articles WHERE id = ?").bind(a.id).run();
        return redirect("/");
      }

      // save content first (if the form carried it and the user may edit)
      if (form.has("title") && canEdit(me, a)) {
        const f = fields(form);
        await env.DB
          .prepare("UPDATE articles SET title=?, summary=?, body=?, updated_at=strftime('%s','now') WHERE id=?")
          .bind(f.title, f.summary, f.body, a.id)
          .run();
      }

      // then the status change, if it is allowed right now
      if (act !== "save" && actionsFor(me, a).some(([k]) => k === act)) {
        const next = act === "submit" ? "in_review" : act === "publish" ? "published" : "draft";
        await env.DB
          .prepare(
            `UPDATE articles SET status = ?, updated_at = strftime('%s','now'),
             published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, strftime('%s','now')) ELSE published_at END,
             published_by = CASE WHEN ? = 'published' THEN ? ELSE published_by END
             WHERE id = ? AND status = ?`
          )
          .bind(next, next, next, me.email, a.id, a.status)
          .run();
      }
      return redirect(`/edit/${a.id}`);
    }
  }

  return redirect("/");
}
