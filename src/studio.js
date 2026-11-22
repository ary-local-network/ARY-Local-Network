import { html, redirect, notFound, sameOrigin, esc } from "./util.js";
import { doc } from "./pages.js";
import { LABEL, STATUSES, makeSlug, randomCode, isEditor, canView, canEdit, canDelete, actionsFor, canCreate } from "./content.js";
import { renderBody, ARTCSS } from "./format.js";
import { upload } from "./media.js";
import { reportsPage, reportsAction } from "./reports.js";

const COVER = /^[a-f0-9]{24}\.(jpg|png|webp)$/;

const X = `<style>${ARTCSS}
.wrap textarea{width:100%;font:inherit;font-size:1rem;background:#15151c;color:#fff;border:1px solid #33333f;border-radius:6px;padding:10px;line-height:1.6}
.wrap input.t{width:100%;font-size:1.2rem;padding:10px}
.field{margin-bottom:18px}.field label{display:block;color:#9ca3af;font-size:.85rem;margin-bottom:6px}
.field label.up{display:inline-block;color:#fff;font-size:.9rem;margin:0 8px 8px 0;cursor:pointer;background:#1f1f29;border:1px solid #33333f;border-radius:6px;padding:5px 10px}
.field label.chk{display:flex;gap:8px;align-items:center;font-size:.95rem}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.s-draft{color:#9ca3af;border-color:#374151}.s-in_review{color:#fcd34d;border-color:#78350f}.s-published{color:#86efac;border-color:#14532d}
.ro{white-space:pre-wrap;line-height:1.6}
a.row{color:#fff;text-decoration:none}
.cprev{max-width:100%;max-height:220px;border-radius:8px;display:block;margin:0 0 10px}
.hint{font-size:.78rem;margin-top:6px;color:#9ca3af}
#preview{margin-top:16px;padding:16px;border:1px dashed #33333f;border-radius:8px}
.sl{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px}
.sl input{flex:1;min-width:220px}
.note{background:#2a1f0a;border:1px solid #78350f;color:#fcd34d;padding:12px 14px;border-radius:8px;margin-bottom:16px;line-height:1.5;white-space:pre-wrap}
</style>`;

const fmt = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") : "");
const fmtSecs = (s) => {
  if (!s) return "—";
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

const getCats = async (env) =>
  (await env.DB.prepare("SELECT id, name FROM categories ORDER BY position, name").all()).results;

const fields = (form) => {
  const c = String(form.get("cover") || "");
  return {
    title: String(form.get("title") || "").trim().slice(0, 200) || "Untitled",
    summary: String(form.get("summary") || "").trim().slice(0, 400),
    body: String(form.get("body") || "").slice(0, 50000),
    cover: COVER.test(c) ? c : "",
    cat: parseInt(String(form.get("category") || ""), 10) || 0,
  };
};

function listView(me, rows, status, openReports) {
  const ed = isEditor(me);
  const chip = (label, v) =>
    `<a class="chip${status === v ? " on" : ""}" href="${v ? `?status=${v}` : "?"}">${label}</a>`;
  const trs = rows
    .map((r) => {
      const pub = r.status === "published";
      return `<tr><td><a class="row" dir="auto" href="/edit/${r.id}">${esc(r.title)}</a></td>
      ${ed ? `<td class="dim">${esc(r.author_name || r.author_email)}</td>` : ""}
      <td><span class="badge s-${r.status}">${LABEL[r.status]}</span>${r.status === "draft" && r.review_note ? ` <span class="badge s-in_review">Changes requested</span>` : ""}</td>
      <td class="dim">${pub ? r.views : "—"}</td><td class="dim">${pub ? fmtSecs(r.avg_secs) : "—"}</td>
      <td class="dim">${fmt(r.updated_at)} UTC</td></tr>`;
    })
    .join("");
  return doc("Studio", `${X}<div class="wrap">
<div class="top"><h2>Studio &middot; ${ed ? "All stories" : "My drafts"}</h2>
 <div class="actions" style="margin:0"><a href="/profile"><button type="button">My profile</button></a>
 ${ed ? `<a href="/reports"><button type="button">Reports${openReports ? ` (${openReports})` : ""}</button></a>` : ""}
 ${canCreate(me) ? `<a href="/new"><button type="button">+ New draft</button></a>` : ""}</div></div>
${ed ? `<div class="chips">${chip("All", "")}${STATUSES.map((s) => chip(LABEL[s], s)).join("")}</div>` : ""}
<div class="tablewrap"><table><tr><th>Title</th>${ed ? "<th>Author</th>" : ""}<th>Status</th><th>Views</th><th>Avg read</th><th>Updated</th></tr>
${trs || `<tr><td colspan="6" class="dim">Nothing here yet.</td></tr>`}</table></div></div>`);
}

function editorView(me, a, newsUrl, slinks = [], cats = []) {
  const isNew = !a;
  const editable = isNew || canEdit(me, a);
  const acts = isNew ? [] : actionsFor(me, a);
  const v = a || { title: "", summary: "", body: "", cover: "", category_id: null };

  const sectionField = `<div class="field"><label>Section</label><select name="category">
    <option value="0">No section</option>${cats
      .map((c) => `<option value="${c.id}"${v.category_id === c.id ? " selected" : ""}>${esc(c.name)}</option>`)
      .join("")}</select></div>`;

  const featuredField =
    isEditor(me) && a && a.status === "published"
      ? `<div class="field"><label class="chk"><input type="checkbox" name="featured"${a.featured ? " checked" : ""}> Feature this story at the top of the home page (replaces the current one)</label></div>`
      : "";

  const banner =
    a && a.status === "draft" && a.review_note
      ? `<div class="note"><strong>${esc(a.review_by || "An editor")} sent this back:</strong><br>${esc(a.review_note)}</div>`
      : "";

  const noteField =
    a && a.status === "in_review" && isEditor(me) && me.email !== a.author_email
      ? `<div class="field" style="margin-top:18px"><label>Note for the journalist (sent along if you send it back to draft)</label>
         <textarea dir="auto" name="note" rows="3" maxlength="1000" placeholder="What needs fixing?"></textarea></div>`
      : "";

  const content = editable
    ? `<div class="field"><label>Cover image (JPG, PNG or WebP, max 5 MB)</label>
         <input type="hidden" name="cover" value="${esc(v.cover || "")}">
         <img id="coverPrev" class="cprev" alt="" ${v.cover ? `src="/m/${esc(v.cover)}"` : `style="display:none"`}>
         <div class="actions" style="margin-top:0"><input type="file" accept="image/jpeg,image/png,image/webp" data-cover>
         <button type="button" data-cover-clear>Remove</button></div></div>
       <div class="field"><label>Title</label><input class="t" dir="auto" name="title" maxlength="200" value="${esc(v.title)}" required></div>
       <div class="field"><label>Summary (front page and link previews)</label><textarea dir="auto" name="summary" rows="2" maxlength="400">${esc(v.summary)}</textarea></div>
       ${sectionField}${featuredField}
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

  const share =
    a && a.status === "published"
      ? `<div class="field" style="margin-top:36px"><label>Tracked share links (each click is counted per device)</label>
         ${slinks
           .map(
             (l) => `<div class="sl"><span>${esc(l.label || "Untitled link")}</span>
             <input readonly value="${esc(newsUrl)}/s/${esc(l.code)}">
             <span class="dim">${l.clicks} clicks &middot; ${l.devices} devices</span></div>`
           )
           .join("")}
         <form method="post" action="/links/new" class="sl"><input type="hidden" name="article" value="${a.id}">
           <input name="label" maxlength="60" placeholder="Label, e.g. WhatsApp group">
           <button>Create link</button></form></div>`
      : "";

  return doc("Studio", `${X}<div class="wrap" style="max-width:820px">
<div class="top"><h2>${isNew ? "New draft" : "Edit"} ${a ? `<span class="badge s-${a.status}">${LABEL[a.status]}</span>` : ""}</h2>
 <div class="dim"><a href="/">&larr; All stories</a>${a && a.status === "published" ? ` &nbsp; <a href="${newsUrl}/a/${esc(a.slug)}">View live</a>` : ""}</div></div>
${banner}
<form method="post" action="${isNew ? "/new" : `/edit/${a.id}`}">${content}${noteField}<div class="actions">${buttons}</div></form>${share}</div>`);
}

function profileView(p, m, newsUrl) {
  const msg = {
    saved: ["Saved.", true],
    bad: ["Handle must be 3-30 letters, numbers or underscores.", false],
    taken: ["That handle is already taken.", false],
  }[m];
  const guess = (p.handle || p.name || "").toLowerCase().replace(/[^a-z0-9_]+/g, "").slice(0, 30);
  return doc("Profile", `${X}<div class="wrap" style="max-width:640px">
<div class="top"><h2>My profile</h2><div class="dim"><a href="/">&larr; All stories</a>${p.handle ? ` &nbsp; <a href="${esc(newsUrl)}/by/${esc(p.handle)}">View public page</a>` : ""}</div></div>
${msg ? `<p style="margin-bottom:14px;color:${msg[1] ? "#86efac" : "#fca5a5"}">${msg[0]}</p>` : ""}
<form method="post" action="/profile">
 <div class="field"><label>Photo (JPG, PNG or WebP, max 5 MB)</label>
  <input type="hidden" name="cover" value="${esc(p.avatar)}">
  <img id="coverPrev" class="cprev" alt="" ${p.avatar ? `src="/m/${esc(p.avatar)}"` : `style="display:none"`}>
  <div class="actions" style="margin-top:0"><input type="file" accept="image/jpeg,image/png,image/webp" data-cover>
  <button type="button" data-cover-clear>Remove</button></div></div>
 <div class="field"><label>Display name (shown on your stories)</label>
  <input class="t" dir="auto" name="display_name" maxlength="60" value="${esc(p.display_name)}" placeholder="${esc(p.name)}"></div>
 <div class="field"><label>Handle (your page will be /by/handle)</label>
  <input class="t" name="handle" maxlength="30" value="${esc(p.handle || guess)}" required pattern="[a-z0-9_]{3,30}"></div>
 <div class="field"><label>Bio</label><textarea dir="auto" name="bio" rows="4" maxlength="500">${esc(p.bio)}</textarea></div>
 <div class="field"><label class="chk">
  <input type="checkbox" name="contact"${p.contact_enabled ? " checked" : ""}> Let readers contact me (your email is only revealed if you reply from your own mail)</label></div>
 <div class="actions"><button>Save profile</button></div></form></div>`);
}

export async function studioRoute(request, url, env, me, newsUrl) {
  const path = url.pathname;
  const method = request.method;

  if (path === "/upload" && method === "POST") return upload(request, url, env);

  if (path === "/reports" && method === "GET") {
    if (!isEditor(me)) return notFound();
    return reportsPage(env, newsUrl);
  }
  if ((path === "/reports/delete" || path === "/reports/dismiss") && method === "POST") {
    if (!isEditor(me)) return notFound();
    return reportsAction(request, url, env);
  }

  if (path === "/preview" && method === "POST") {
    if (!sameOrigin(request, url)) return notFound();
    const body = String((await request.formData()).get("body") || "").slice(0, 50000);
    return new Response(renderBody(body), {
      headers: { "content-type": "text/html;charset=UTF-8", "cache-control": "no-store" },
    });
  }

  if (path === "/profile") {
    if (method === "GET") {
      const p = await env.DB
        .prepare("SELECT display_name, name, handle, bio, avatar, contact_enabled FROM users WHERE email = ?")
        .bind(me.email).first();
      return html(profileView(p, url.searchParams.get("m"), newsUrl));
    }
    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const f = await request.formData();
      const handle = String(f.get("handle") || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,30}$/.test(handle)) return redirect("/profile?m=bad");
      const av = String(f.get("cover") || "");
      try {
        await env.DB
          .prepare("UPDATE users SET display_name=?, handle=?, bio=?, avatar=?, contact_enabled=? WHERE email=?")
          .bind(
            String(f.get("display_name") || "").trim().slice(0, 60),
            handle,
            String(f.get("bio") || "").trim().slice(0, 500),
            COVER.test(av) ? av : "",
            f.get("contact") ? 1 : 0,
            me.email
          )
          .run();
      } catch {
        return redirect("/profile?m=taken");
      }
      return redirect("/profile?m=saved");
    }
  }

  if (path === "/links/new" && method === "POST") {
    if (!sameOrigin(request, url)) return notFound();
    const f = await request.formData();
    const a = await env.DB.prepare("SELECT * FROM articles WHERE id = ?").bind(Number(f.get("article"))).first();
    if (!a || !canView(me, a) || a.status !== "published") return notFound();
    await env.DB
      .prepare("INSERT INTO links (code, article_id, label, created_by) VALUES (?,?,?,?)")
      .bind(randomCode(7), a.id, String(f.get("label") || "").trim().slice(0, 60), me.email)
      .run();
    return redirect(`/edit/${a.id}`);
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
        `SELECT a.id, a.title, a.status, a.updated_at, a.author_email, a.review_note,
                COALESCE(NULLIF(u.display_name,''), u.name) AS author_name,
                (SELECT COUNT(*) FROM view_events v WHERE v.article_id = a.id) AS views,
                (SELECT AVG(v.secs) FROM view_events v WHERE v.article_id = a.id AND v.secs >= 5) AS avg_secs
         FROM articles a LEFT JOIN users u ON u.email = a.author_email
         ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY a.updated_at DESC LIMIT 100`
      )
      .bind(...args)
      .all();
    let openReports = 0;
    if (isEditor(me)) {
      openReports = (
        await env.DB
          .prepare(
            `SELECT COUNT(DISTINCT r.comment_id) AS n FROM comment_reports r
             JOIN comments c ON c.id = r.comment_id WHERE r.status = 'open'`
          )
          .first()
      ).n;
    }
    return html(listView(me, results, status, openReports));
  }

  if (path === "/new") {
    if (!canCreate(me)) return notFound();
    if (method === "GET") return html(editorView(me, null, newsUrl, [], await getCats(env)));
    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const f = fields(await request.formData());
      const r = await env.DB
        .prepare(
          `INSERT INTO articles (slug, title, summary, body, cover, category_id, author_email)
           VALUES (?,?,?,?,?,(SELECT id FROM categories WHERE id = ?),?)`
        )
        .bind(makeSlug(), f.title, f.summary, f.body, f.cover, f.cat, me.email)
        .run();
      return redirect(`/edit/${r.meta.last_row_id}`);
    }
  }

  const m = path.match(/^\/edit\/(\d+)$/);
  if (m) {
    const a = await env.DB.prepare("SELECT * FROM articles WHERE id = ?").bind(Number(m[1])).first();
    if (!a || !canView(me, a)) return notFound();

    if (method === "GET") {
      let slinks = [];
      if (a.status === "published") {
        slinks = (
          await env.DB
            .prepare(
              `SELECT l.id, l.code, l.label, COUNT(c.id) AS clicks, COUNT(DISTINCT c.vid) AS devices
               FROM links l LEFT JOIN link_clicks c ON c.link_id = l.id
               WHERE l.article_id = ? GROUP BY l.id ORDER BY l.created_at DESC`
            )
            .bind(a.id).all()
        ).results;
      }
      return html(editorView(me, a, newsUrl, slinks, await getCats(env)));
    }

    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const form = await request.formData();
      const act = String(form.get("do") || "save");

      if (act === "delete") {
        if (canDelete(me, a)) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM link_clicks WHERE link_id IN (SELECT id FROM links WHERE article_id = ?)").bind(a.id),
            env.DB.prepare("DELETE FROM links WHERE article_id = ?").bind(a.id),
            env.DB.prepare("DELETE FROM view_events WHERE article_id = ?").bind(a.id),
            env.DB.prepare("DELETE FROM comments WHERE article_id = ?").bind(a.id),
            env.DB.prepare("DELETE FROM articles WHERE id = ?").bind(a.id),
          ]);
        }
        return redirect("/");
      }

      if (form.has("title") && canEdit(me, a)) {
        const f = fields(form);
        const credit = isEditor(me) && me.email !== a.author_email ? 1 : 0;
        const stmts = [
          env.DB
            .prepare(
              `UPDATE articles SET title=?, summary=?, body=?, cover=?,
               category_id = (SELECT id FROM categories WHERE id = ?),
               edited_by = CASE WHEN ? = 1 THEN ? ELSE edited_by END,
               updated_at=strftime('%s','now') WHERE id=?`
            )
            .bind(f.title, f.summary, f.body, f.cover, f.cat, credit, me.email, a.id),
        ];
        // featured: editors only, published stories only, one at a time
        if (isEditor(me) && a.status === "published") {
          const feat = form.get("featured") ? 1 : 0;
          if (feat) stmts.push(env.DB.prepare("UPDATE articles SET featured = 0 WHERE featured = 1 AND id != ?").bind(a.id));
          stmts.push(env.DB.prepare("UPDATE articles SET featured = ? WHERE id = ?").bind(feat, a.id));
        }
        await env.DB.batch(stmts);
      }

      if (act !== "save" && actionsFor(me, a).some(([k]) => k === act)) {
        const next = act === "submit" ? "in_review" : act === "publish" ? "published" : "draft";
        const note = String(form.get("note") || "").trim().slice(0, 1000);
        const sendBack = act === "to_draft" && a.status === "in_review" && isEditor(me) && me.email !== a.author_email ? 1 : 0;
        await env.DB
          .prepare(
            `UPDATE articles SET status = ?, updated_at = strftime('%s','now'),
             published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, strftime('%s','now')) ELSE published_at END,
             published_by = CASE WHEN ? = 'published' THEN ? ELSE published_by END,
             review_note = CASE WHEN ? = 1 THEN ? WHEN ? IN ('in_review','published') THEN '' ELSE review_note END,
             review_by   = CASE WHEN ? = 1 THEN ? WHEN ? IN ('in_review','published') THEN NULL ELSE review_by END
             WHERE id = ? AND status = ?`
          )
          .bind(next, next, next, me.email, sendBack, note, next, sendBack, me.name || "An editor", next, a.id, a.status)
          .run();
      }
      return redirect(`/edit/${a.id}`);
    }
  }

  return redirect("/");
}