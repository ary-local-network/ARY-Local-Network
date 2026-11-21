import { html, redirect, notFound, esc } from "./util.js";
import { doc } from "./pages.js";
import { atLeast } from "./roles.js";
import { renderBody, ARTCSS } from "./format.js";

const DN = "COALESCE(NULLIF(u.display_name,''), u.name)";
const WORDS = "(LENGTH(a.body) - LENGTH(REPLACE(a.body, ' ', '')) + 1)";

const X = `<style>${ARTCSS}
.site{max-width:760px;margin:0 auto;padding:24px 20px 80px}
.story{padding:20px 0;border-bottom:1px solid #20202a}
.thumb{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;margin-bottom:12px;display:block}
.story h3{font-size:1.3rem}.story h3 a{color:#fff;text-decoration:none}
.story p{margin-top:8px;color:#d1d5db;line-height:1.5}
.meta{color:#9ca3af;font-size:.85rem;margin-top:8px}
.meta a{color:#9ca3af}
.cover{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;margin-bottom:20px;display:block}
.art h1{font-size:clamp(1.8rem,5vw,2.6rem);line-height:1.2}
.art .lede{margin:14px 0 6px;font-size:1.2rem;color:#d1d5db;line-height:1.5}
.credit{margin-top:24px;color:#9ca3af;font-size:.9rem;font-style:italic}
.credit a{color:#9ca3af}
.soon{text-align:center;padding:80px 0;color:#9ca3af}
.cform{margin:16px 0}
.cform textarea{width:100%;font:inherit;background:#15151c;color:#fff;border:1px solid #33333f;border-radius:6px;padding:10px;margin-bottom:8px}
.cm{padding:14px 0;border-bottom:1px solid #20202a}
.cm .by{font-size:.85rem;color:#9ca3af}
.cm p{margin-top:6px;line-height:1.6;white-space:pre-wrap}
.prof{display:flex;gap:20px;align-items:center;margin-bottom:8px}
.prof h1{font-size:1.8rem}
.avatar{width:96px;height:96px;border-radius:50%;object-fit:cover;flex:none}
.role{color:#9ca3af;text-transform:capitalize;font-size:.9rem;margin:2px 0 8px}
.bio{white-space:pre-wrap;line-height:1.6;color:#d1d5db}
</style>`;

const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const meta = (p, c) => `<meta property="${p}" content="${esc(c)}">`;
const mins = (w) => Math.max(1, Math.round((w || 0) / 200));
const person = (name, handle) =>
  handle ? `<a href="/by/${esc(handle)}">${esc(name || "ARY News")}</a>` : esc(name || "ARY News");

const frame = (title, inner, head = "") => doc(title, `${X}<div class="site">${inner}</div>`, head);

const card = (r, showAuthor = true) => `<div class="story">
  ${r.cover ? `<a href="/a/${esc(r.slug)}"><img class="thumb" src="/m/${esc(r.cover)}" alt="" loading="lazy"></a>` : ""}
  <h3 dir="auto"><a href="/a/${esc(r.slug)}">${esc(r.title)}</a></h3>
  ${r.summary ? `<p dir="auto">${esc(r.summary)}</p>` : ""}
  <div class="meta">${showAuthor ? person(r.author_name, r.author_handle) + " &middot; " : ""}${day(r.published_at)} &middot; ${mins(r.words)} min read</div></div>`;

function commentsView(list, user, slug, slow) {
  const items = list
    .map((c) => {
      const del =
        user && (c.author_email === user.email || atLeast(user, "editor"))
          ? `<form method="post" action="/c/${c.id}/delete" style="display:inline"><button class="link">Delete</button></form>`
          : "";
      return `<div class="cm"><div class="by">${esc(c.name || "Reader")} &middot; ${day(c.created_at)} ${del}</div><p dir="auto">${esc(c.body)}</p></div>`;
    })
    .join("");
  const form = user
    ? `<form class="cform" method="post" action="/a/${slug}/comment">
        <textarea name="body" rows="3" maxlength="2000" dir="auto" placeholder="Write a comment..." required></textarea>
        <button>Post comment</button></form>
       ${slow ? `<p class="dim">Slow down a little. Try again in a minute.</p>` : ""}`
    : `<p class="dim" style="margin:12px 0"><a href="/login">Sign in</a> to comment.</p>`;
  return `<section id="comments" style="margin-top:48px"><h2>Comments (${list.length})</h2>${form}${items}</section>`;
}

const MSG = {
  sent: "Message sent.",
  short: "Please write a little more (at least 10 characters).",
  slow: "You've sent a few messages already. Try again later.",
  fail: "Couldn't send right now. Please try again later.",
  self: "That's your own profile.",
};

function contactBox(p, user, m) {
  if (!p.contact_enabled || (user && user.email === p.email)) return "";
  const note = MSG[m] ? `<p class="dim" style="margin:8px 0">${MSG[m]}</p>` : "";
  const first = esc(String(p.name || "").split(" ")[0] || "this author");
  const body = user
    ? `<form class="cform" method="post" action="/by/${esc(p.handle)}/contact">
        <textarea name="message" rows="4" minlength="10" maxlength="3000" dir="auto" placeholder="Your message" required></textarea>
        <p class="dim" style="font-size:.8rem;margin:0 0 8px">Your name and email are shared so ${first} can reply.</p>
        <button>Send message</button></form>`
    : `<p class="dim" style="margin:8px 0"><a href="/login">Sign in</a> to send a message.</p>`;
  return `<section id="contact" style="margin-top:24px"><h2 style="font-size:1.2rem">Contact ${first}</h2>${note}${body}</section>`;
}

export async function newsRoute(url, env, user, links) {
  const PAGE = 20;

  if (url.pathname === "/") {
    const page = Math.max(0, parseInt(url.searchParams.get("page") || "0", 10) || 0);
    const { results } = await env.DB
      .prepare(
        `SELECT a.slug, a.title, a.summary, a.cover, a.published_at, ${WORDS} AS words,
                ${DN} AS author_name, u.handle AS author_handle
         FROM articles a LEFT JOIN users u ON u.email = a.author_email
         WHERE a.status = 'published' ORDER BY a.published_at DESC LIMIT ? OFFSET ?`
      )
      .bind(PAGE + 1, page * PAGE)
      .all();
    const items = results.slice(0, PAGE);
    const list = items.length
      ? items.map((r) => card(r)).join("")
      : `<div class="soon"><h2>Something new is coming soon.</h2></div>`;
    const pager = `<div class="pager">${page > 0 ? `<a href="?page=${page - 1 || ""}">&larr; Newer</a>` : ""}
      ${results.length > PAGE ? `<a href="?page=${page + 1}">Older &rarr;</a>` : ""}</div>`;
    const head = meta("og:type", "website") + meta("og:site_name", "ARY News") + meta("og:title", "ARY News") + meta("og:url", links.news);
    return html(frame("ARY News", list + pager, head));
  }

  const am = url.pathname.match(/^\/by\/([a-z0-9_]{3,30})$/);
  if (am) {
    const p = await env.DB
      .prepare(
        `SELECT u.email, u.handle, u.role, u.bio, u.avatar, u.contact_enabled, ${DN} AS name
         FROM users u WHERE u.handle = ? AND u.status = 'active' AND u.role != 'viewer'`
      )
      .bind(am[1]).first();
    if (!p) return notFound();
    const { results } = await env.DB
      .prepare(
        `SELECT a.slug, a.title, a.summary, a.cover, a.published_at, ${WORDS} AS words
         FROM articles a WHERE a.author_email = ? AND a.status = 'published'
         ORDER BY a.published_at DESC LIMIT 50`
      )
      .bind(p.email).all();
    const head =
      meta("og:type", "profile") + meta("og:site_name", "ARY News") + meta("og:title", `${p.name} | ARY News`) +
      (p.bio ? meta("og:description", p.bio.slice(0, 200)) : "") +
      (p.avatar ? meta("og:image", `${links.news}/m/${p.avatar}`) : "");
    return html(
      frame(
        `${p.name} | ARY News`,
        `<div class="prof">${p.avatar ? `<img class="avatar" src="/m/${esc(p.avatar)}" alt="">` : ""}
          <div><h1 dir="auto">${esc(p.name)}</h1><div class="role">${esc(p.role)}</div>
          ${p.bio ? `<div class="bio" dir="auto">${esc(p.bio)}</div>` : ""}</div></div>
         ${contactBox(p, user, url.searchParams.get("m"))}
         <h2 style="margin:28px 0 4px">Stories</h2>
         ${results.length ? results.map((r) => card(r, false)).join("") : `<p class="dim" style="margin-top:12px">No published stories yet.</p>`}`,
        head
      )
    );
  }

  const m = url.pathname.match(/^\/a\/([a-z0-9-]{1,80})$/);
  if (m) {
    const slug = m[1];
    const [ar, cm] = await env.DB.batch([
      env.DB
        .prepare(
          `SELECT a.title, a.summary, a.body, a.cover, a.published_at,
                  ${DN} AS author_name, u.handle AS author_handle,
                  COALESCE(NULLIF(e.display_name,''), e.name) AS editor_name, e.handle AS editor_handle
           FROM articles a
           LEFT JOIN users u ON u.email = a.author_email
           LEFT JOIN users e ON e.email = a.edited_by
           WHERE a.slug = ? AND a.status = 'published'`
        )
        .bind(slug),
      env.DB
        .prepare(
          `SELECT c.id, c.body, c.created_at, c.author_email, ${DN} AS name
           FROM comments c JOIN articles a ON a.id = c.article_id
           LEFT JOIN users u ON u.email = c.author_email
           WHERE a.slug = ? AND a.status = 'published' ORDER BY c.created_at, c.id LIMIT 200`
        )
        .bind(slug),
    ]);
    const a = ar.results[0];
    if (!a) return notFound();

    const words = a.body.trim().split(/\s+/).filter(Boolean).length;
    const desc = a.summary || "ARY News";
    const img = a.cover ? `${links.news}/m/${a.cover}` : "";
    const head =
      `<meta name="description" content="${esc(desc)}">` +
      meta("og:type", "article") + meta("og:site_name", "ARY News") + meta("og:title", a.title) +
      meta("og:description", desc) + meta("og:url", `${links.news}/a/${slug}`) +
      (img ? meta("og:image", img) : "") +
      `<meta name="twitter:card" content="${img ? "summary_large_image" : "summary"}">`;

    return html(
      frame(
        `${a.title} | ARY News`,
        `<article class="art">
          <div id="ary-a" data-a="${esc(slug)}" hidden></div>
          ${a.cover ? `<img class="cover" src="/m/${esc(a.cover)}" alt="">` : ""}
          <h1 dir="auto">${esc(a.title)}</h1>
          ${a.summary ? `<p class="lede" dir="auto">${esc(a.summary)}</p>` : ""}
          <div class="meta" style="margin-bottom:24px">${person(a.author_name, a.author_handle)} &middot; ${day(a.published_at)} &middot; ${mins(words)} min read</div>
          <div class="text">${renderBody(a.body)}</div>
          ${a.editor_name ? `<p class="credit">Edited by ${person(a.editor_name, a.editor_handle)}</p>` : ""}</article>
         ${commentsView(cm.results, user, slug, url.searchParams.get("c") === "slow")}`,
        head
      )
    );
  }

  return redirect("/");
}