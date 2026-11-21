import { html, redirect, notFound, sameOrigin, esc } from "./util.js";
import { doc } from "./pages.js";
import { LABEL, STATUSES, makeSlug, isEditor, canView, canEdit, canDelete, actionsFor, canCreate } from "./content.js";
import { renderBody, ARTCSS } from "./format.js";
import { upload } from "./media.js";

const COVER = /^[a-f0-9]{24}\.(jpg|png|webp)$/;

const X = `<style>${ARTCSS}
.wrap textarea{width:100%;font:inherit;font-size:1rem;background:#15151c;color:#fff;border:1px solid #33333f;border-radius:6px;padding:10px;line-height:1.6}
.wrap input.t{width:100%;font-size:1.2rem;padding:10px}
.field{margin-bottom:18px}.field label{display:block;color:#9ca3af;font-size:.85rem;margin-bottom:6px}
.field label.up{display:inline-block;color:#fff;font-size:.9rem;margin:0 8px 8px 0;cursor:pointer;background:#1f1f29;border:1px solid #33333f;border-radius:6px;padding:5px 10px}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.s-draft{color:#9ca3af;border-color:#374151}.s-in_review{color:#fcd34d;border-color:#78350f}.s-published{color:#86efac;border-color:#14532d}
.ro{white-space:pre-wrap;line-height:1.6}
a.row{color:#fff;text-decoration:none}
.cprev{max-width:100%;max-height:220px;border-radius:8px;display:block;margin:0 0 10px}
.hint{font-size:.78rem;margin-top:6px;color:#9ca3af}
#preview{margin-top:16px;padding:16px;border:1px dashed #33333f;border-radius:8px}
</style>`;

const fmt = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") : "");

const fields = (form) => {
  const c = String(form.get("cover") || "");
  return {
    title: String(form.get("title") || "").trim().slice(0, 200) || "Untitled",
    summary: String(form.get("summary") || "").trim().slice(0, 400),
    body: String(form.get("body") || "").slice(0, 50000),
    cover: COVER.test(c) ? c : "",
  };
};

function listView(me, rows, status) {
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
 ${canCreate(me) ? `<a href="/new"><button type="button">+ New draft</button></a>` : ""}</div>
${ed ? `<div class="chips">${chip("All", "")}${STATUSES.map((s) => chip(LABEL[s], s)).join("")}</div>` : ""}
<div class="tablewrap"><table><tr><th>Title</th>${ed ? "<th>Author</th>" : ""}<th>Status</th><th>Updated</th></tr>
${trs || `<tr><td colspan="4" class="dim">Nothing here yet.</td></tr>`}</table></div></div>`);
}

function editorView(me, a, newsUrl) {
  const isNew = !a;
  const editable = isNew || canEdit(me, a);
  const acts = isNew ? [] : actionsFor(me, a);
  const v = a || { title: "", summary: "", body: "", cover: "" };

  const content = editable
    ? `<div class="field"><label>Cover image (JPG, PNG or WebP, max 5 MB)</label>
         <input type="hidden" name="cover" value="${esc(v.cover || "")}">
         <img id="coverPrev" class="cprev" alt="" ${v.cover ? `src="/m/${esc(v.cover)}"` : `style="display:none"`}>
         <div class="actions" style="margin-top:0"><input type="file" accept="image/jpeg,image/png,image/webp" data-cover>
         <button type="button" data-cover-clear>Remove</button></div></div>
       <div class="field"><label>Title</label><input class="t" dir="auto" name="title" maxlength="200" value="${esc(v.title)}" required></div>
       <div class="field"><label>Summary (front page and link previews)</label><textarea dir="auto" name="summary" rows="2" maxlength="400">${esc(v.summary)}</textarea></div>
       <div class="field"><label>Story</label>
         <div><label class="up">+ Insert image<input type="file" hidden accept="image/jpeg,image/png,image/webp" data-insert></label>
         <button type="button" data-preview>Preview</button></div>
         <textarea id="body" dir="auto" name="body" rows="18" maxlength="50000">${esc(v.body)}</textarea>
         <div class="hint"># Heading &middot; ## Subheading &middot; **bold** &middot; *italic* &middot; [text](https://link) &middot; &gt; quote &middot; - list item &middot; blank line = new paragraph</div>
         <div id="preview" class="art" style="display:none"><div class="text"></div></div></div>`
    : `<div class="art">${v.cover ? `<img class="cprev" src="/m/${esc(v.cover)}" alt="">` : ""}
       <h2 dir="auto">${esc(v.title)}</h2><p class="dim ro" dir="auto" style="margin:12px 0">${esc(v.summary)}</p>
       <div class="text">${renderBody(v.body)}</div></div>
       <p class="dim" style="margin-top:16px">This story is locked for you in its current status.</p>`;

  const buttons =
    (editable ? `<button name="do" value="save">Save</button>` : "") +
    acts.map(([k, l]) => `<button name="do" value="${k}">${esc(l)}</button>`).join("") +
    (!isNew && canDelete(me, a) ? `<button class="danger" name="do" value="delete">Delete</button>` : "");

  return doc("Studio", `${X}<div class="wrap" style="max-width:820px">
<div class="top"><h2>${isNew ? "New draft" : "Edit"} ${a ? `<span class="badge s-${a.status}">${LABEL[a.status]}</span>` : ""}</h2>
 <div class="dim"><a href="/">&larr; All stories</a>${a && a.status === "published" ? ` &nbsp; <a href="${newsUrl}/a/${esc(a.slug)}">View live</a>` : ""}</div></div>
<form method="post" action="${isNew ? "/new" : `/edit/${a.id}`}">${content}<div class="actions">${buttons}</div></form></div>`);
}

export async function studioRoute(request, url, env, me, newsUrl) {
  const path = url.pathname;
  const method = request.method;

  if (path === "/upload" && method === "POST") return upload(request, url, env);

  if (path === "/preview" && method === "POST") {
    if (!sameOrigin(request, url)) return notFound();
    const body = String((await request.formData()).get("body") || "").slice(0, 50000);
    return new Response(renderBody(body), {
      headers: { "content-type": "text/html;charset=UTF-8", "cache-control": "no-store" },
    });
  }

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
    return html(listView(me, results, status));
  }

  if (path === "/new") {
    if (!canCreate(me)) return notFound();
    if (method === "GET") return html(editorView(me, null, newsUrl));
    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const f = fields(await request.formData());
      const r = await env.DB
        .prepare("INSERT INTO articles (slug, title, summary, body, cover, author_email) VALUES (?,?,?,?,?,?)")
        .bind(makeSlug(f.title), f.title, f.summary, f.body, f.cover, me.email)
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
        if (canDelete(me, a)) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM comments WHERE article_id = ?").bind(a.id),
            env.DB.prepare("DELETE FROM articles WHERE id = ?").bind(a.id),
          ]);
        }
        return redirect("/");
      }

      if (form.has("title") && canEdit(me, a)) {
        const f = fields(form);
        await env.DB
          .prepare("UPDATE articles SET title=?, summary=?, body=?, cover=?, updated_at=strftime('%s','now') WHERE id=?")
          .bind(f.title, f.summary, f.body, f.cover, a.id)
          .run();
      }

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