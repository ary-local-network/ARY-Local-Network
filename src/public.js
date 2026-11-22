import { html, redirect, notFound, esc } from "./util.js";
import { doc } from "./pages.js";
import { atLeast } from "./roles.js";
import { renderBody, ARTCSS } from "./format.js";

const DN = "COALESCE(NULLIF(u.display_name,''), u.name)";
const WORDS = "(LENGTH(a.body) - LENGTH(REPLACE(a.body, ' ', '')) + 1)";
const SEL = `a.slug, a.title, a.summary, a.cover, a.published_at, ${WORDS} AS words,
  ${DN} AS author_name, u.handle AS author_handle, c.name AS cat_name, c.slug AS cat_slug`;
const FROM = `FROM articles a LEFT JOIN users u ON u.email = a.author_email
  LEFT JOIN categories c ON c.id = a.category_id`;
const catsQ = (env) => env.DB.prepare("SELECT slug, name FROM categories ORDER BY position, name");

const X = `<style>${ARTCSS}
.site{max-width:760px;margin:0 auto;padding:24px 20px 80px}
.secbar{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px}
.secbar a{flex:none;padding:6px 14px;border-radius:999px;border:1px solid #33333f;text-decoration:none;font-size:.88rem;color:#d1d5db;white-space:nowrap}
.secbar a.on{background:#e11d2e;border-color:#e11d2e;color:#fff}
.sbox{display:flex;gap:8px;margin:12px 0 20px}
.sbox input{flex:1}
.kicker{display:inline-block;font-size:.76rem;text-transform:uppercase;letter-spacing:.06em;color:#e11d2e;text-decoration:none;margin-bottom:6px}
.story{padding:20px 0;border-bottom:1px solid #20202a}
.thumb{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;margin-bottom:12px;display:block}
.story h3{font-size:1.3rem}.story h3 a{color:#fff;text-decoration:none}
.story p{margin-top:8px;color:#d1d5db;line-height:1.5}
.hero{padding:4px 0 24px;border-bottom:1px solid #20202a}
.hero h2{font-size:clamp(1.6rem,4.5vw,2.3rem);line-height:1.2}
.hero h2 a{color:#fff;text-decoration:none}
.hero p{margin-top:10px;font-size:1.1rem;line-height:1.5;color:#d1d5db}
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
const pageNum = (url) => Math.max(0, parseInt(url.searchParams.get("page") || "0", 10) || 0);
const person = (name, handle) =>
  handle ? `<a href="/by/${esc(handle)}">${esc(name || "ARY News")}</a>` : esc(name || "ARY News");
const kicker = (r) =>
  r.cat_slug ? `<a class="kicker" href="/section/${esc(r.cat_slug)}">${esc(r.cat_name)}</a>` : "";

const frame = (title, inner, head = "") =>
  doc(
    title,
    `${X}<div class="site">${inner}<p class="dim" style="margin-top:48px;font-size:.85rem"><a href="/privacy">Privacy</a> &middot; <a href="/terms">Terms</a> &middot; <a href="/rss.xml">RSS</a></p></div>`,
    head
  );

// Section pills + search box. `active` is "" for Latest, a section slug, or null for none.
const bar = (cats, active, q = "") => `<div class="secbar"><a href="/"${active === "" ? ' class="on"' : ""}>Latest</a>${cats
  .map((c) => `<a href="/section/${esc(c.slug)}"${active === c.slug ? ' class="on"' : ""}>${esc(c.name)}</a>`)
  .join("")}</div>
<form class="sbox" method="get" action="/search"><input name="q" value="${esc(q)}" placeholder="Search stories" maxlength="100" dir="auto"><button>Search</button></form>`;

const pager = (page, hasNext, href) =>
  `<div class="pager">${page > 0 ? `<a href="${esc(href(page - 1))}">&larr; Newer</a>` : ""}${
    hasNext ? `<a href="${esc(href(page + 1))}">Older &rarr;</a>` : ""
  }</div>`;
const plainHref = (n) => (n ? `?page=${n}` : "?");

const byline = (r) => `${person(r.author_name, r.author_handle)} &middot; ${day(r.published_at)} &middot; ${mins(r.words)} min read`;

const card = (r, showAuthor = true) => `<div class="story">
  ${r.cover ? `<a href="/a/${esc(r.slug)}"><img class="thumb" src="/m/${esc(r.cover)}" alt="" loading="lazy"></a>` : ""}
  ${kicker(r)}
  <h3 dir="auto"><a href="/a/${esc(r.slug)}">${esc(r.title)}</a></h3>
  ${r.summary ? `<p dir="auto">${esc(r.summary)}</p>` : ""}
  <div class="meta">${showAuthor ? byline(r) : `${day(r.published_at)} &middot; ${mins(r.words)} min read`}</div></div>`;

const heroCard = (r) => `<div class="hero">
  ${r.cover ? `<a href="/a/${esc(r.slug)}"><img class="thumb" src="/m/${esc(r.cover)}" alt=""></a>` : ""}
  ${kicker(r)}
  <h2 dir="auto"><a href="/a/${esc(r.slug)}">${esc(r.title)}</a></h2>
  ${r.summary ? `<p dir="auto">${esc(r.summary)}</p>` : ""}
  <div class="meta">${byline(r)}</div></div>`;

function commentsView(list, user, slug, slow, reported) {
  const items = list
    .map((c) => {
      const mine = user && c.author_email === user.email;
      const del =
        user && (mine || atLeast(user, "editor"))
          ? `<form method="post" action="/c/${c.id}/delete" style="display:inline"><button class="link">Delete</button></form>`
          : "";
      const rep = user && !mine
        ? `<form method="post" action="/c/${c.id}/report" style="display:inline"><button class="link">Report</button></form>`
        : "";
      return `<div class="cm"><div class="by">${esc(c.name || "Reader")} &middot; ${day(c.created_at)} &nbsp;${del} ${rep}</div><p dir="auto">${esc(c.body)}</p></div>`;
    })
    .join("");
  const form = user
    ? `<form class="cform" method="post" action="/a/${slug}/comment">
        <textarea name="body" rows="3" maxlength="2000" dir="auto" placeholder="Write a comment..." required></textarea>
        <button>Post comment</button></form>
       ${slow ? `<p class="dim">Slow down a little. Try again in a minute.</p>` : ""}`
    : `<p class="dim" style="margin:12px 0"><a href="/login">Sign in</a> to comment.</p>`;
  return `<section id="comments" style="margin-top:48px"><h2>Comments (${list.length})</h2>${
    reported ? `<p class="dim" style="margin:8px 0">Thanks, our editors will take a look.</p>` : ""
  }${form}${items}</section>`;
}

const shareRow = (title, link) => {
  const both = encodeURIComponent(`${title} ${link}`);
  return `<style>.share{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 24px}
.share a{padding:5px 12px;border-radius:999px;border:1px solid #33333f;font-size:.82rem;text-decoration:none;color:#d1d5db}
.share a.wa{background:#128c4a;border-color:#128c4a;color:#fff}</style>
<div class="share">
  <a class="wa" href="https://wa.me/?text=${both}" target="_blank" rel="noopener">Share on WhatsApp</a>
  <a href="https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&amp;url=${encodeURIComponent(link)}" target="_blank" rel="noopener">X</a>
  <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}" target="_blank" rel="noopener">Facebook</a></div>`;
};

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

  // ---------- home ----------
  if (url.pathname === "/") {
    const page = pageNum(url);
    const [hr, lr, cr] = await env.DB.batch([
      env.DB.prepare(
        `SELECT ${SEL} ${FROM} WHERE a.status = 'published' AND a.featured = 1
         ORDER BY a.published_at DESC LIMIT 1`
      ),
      env.DB
        .prepare(
          `SELECT ${SEL} ${FROM} WHERE a.status = 'published' AND a.featured = 0
           ORDER BY a.published_at DESC LIMIT ? OFFSET ?`
        )
        .bind(PAGE + 1, page * PAGE),
      catsQ(env),
    ]);
    const hero = page === 0 ? hr.results[0] : null;
    const items = lr.results.slice(0, PAGE);
    const body =
      hero || items.length
        ? (hero ? heroCard(hero) : "") + items.map((r) => card(r)).join("")
        : `<div class="soon"><h2>Something new is coming soon.</h2></div>`;
    const head = meta("og:type", "website") + meta("og:site_name", "ARY News") + meta("og:title", "ARY News") + meta("og:url", links.news);
    return html(frame("ARY News", bar(cr.results, "") + body + pager(page, lr.results.length > PAGE, plainHref), head));
  }

  // ---------- section ----------
  const sm = url.pathname.match(/^\/section\/([a-z0-9-]{1,60})$/);
  if (sm) {
    const page = pageNum(url);
    const [lr, cr] = await env.DB.batch([
      env.DB
        .prepare(
          `SELECT ${SEL} ${FROM} WHERE a.status = 'published' AND c.slug = ?
           ORDER BY a.published_at DESC LIMIT ? OFFSET ?`
        )
        .bind(sm[1], PAGE + 1, page * PAGE),
      catsQ(env),
    ]);
    const cat = cr.results.find((c) => c.slug === sm[1]);
    if (!cat) return notFound();
    const items = lr.results.slice(0, PAGE);
    const body = items.length
      ? items.map((r) => card(r)).join("")
      : `<p class="dim" style="margin-top:12px">No stories in this section yet.</p>`;
    const head = meta("og:type", "website") + meta("og:site_name", "ARY News") + meta("og:title", `${cat.name} | ARY News`);
    return html(
      frame(
        `${cat.name} | ARY News`,
        bar(cr.results, cat.slug) + `<h2 dir="auto" style="margin:4px 0 0">${esc(cat.name)}</h2>` + body +
          pager(page, lr.results.length > PAGE, plainHref),
        head
      )
    );
  }

  // ---------- search ----------
  if (url.pathname === "/search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const page = pageNum(url);
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const [cr, sr] = await env.DB.batch([
      catsQ(env),
      q.length >= 2
        ? env.DB
            .prepare(
              `SELECT ${SEL} ${FROM} WHERE a.status = 'published'
               AND (a.title LIKE ? ESCAPE '\\' OR a.summary LIKE ? ESCAPE '\\' OR a.body LIKE ? ESCAPE '\\')
               ORDER BY (a.title LIKE ? ESCAPE '\\') DESC, a.published_at DESC LIMIT ? OFFSET ?`
            )
            .bind(like, like, like, like, PAGE + 1, page * PAGE)
        : env.DB.prepare("SELECT 1 WHERE 0"),
    ]);
    const items = sr.results.slice(0, PAGE);
    const heading =
      q.length >= 2 ? `Results for &ldquo;${esc(q)}&rdquo;` : "Search";
    const body =
      q.length < 2
        ? `<p class="dim" style="margin-top:12px">Type at least 2 characters.</p>`
        : items.length
        ? items.map((r) => card(r)).join("")
        : `<p class="dim" style="margin-top:12px">No stories found.</p>`;
    const href = (n) => "?" + new URLSearchParams({ q, ...(n ? { page: String(n) } : {}) });
    return html(
      frame(
        "Search | ARY News",
        bar(cr.results, null, q) + `<h2 dir="auto" style="margin:4px 0 0">${heading}</h2>` + body +
          pager(page, sr.results.length > PAGE, href),
        `<meta name="robots" content="noindex">`
      )
    );
  }

  // ---------- author ----------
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
        `SELECT ${SEL} ${FROM} WHERE a.author_email = ? AND a.status = 'published'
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

  // ---------- story ----------
  const m = url.pathname.match(/^\/a\/([a-z0-9-]{1,80})$/);
  if (m) {
    const slug = m[1];
    const [ar, cm, cr] = await env.DB.batch([
      env.DB
        .prepare(
          `SELECT a.title, a.summary, a.body, a.cover, a.published_at,
                  ${DN} AS author_name, u.handle AS author_handle,
                  COALESCE(NULLIF(e.display_name,''), e.name) AS editor_name, e.handle AS editor_handle,
                  c.name AS cat_name, c.slug AS cat_slug
           FROM articles a
           LEFT JOIN users u ON u.email = a.author_email
           LEFT JOIN users e ON e.email = a.edited_by
           LEFT JOIN categories c ON c.id = a.category_id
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
      catsQ(env),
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
        `${bar(cr.results, a.cat_slug || null)}<article class="art">
          <div id="ary-a" data-a="${esc(slug)}" hidden></div>
          ${a.cover ? `<img class="cover" src="/m/${esc(a.cover)}" alt="">` : ""}
          ${kicker(a)}
          <h1 dir="auto">${esc(a.title)}</h1>
          ${a.summary ? `<p class="lede" dir="auto">${esc(a.summary)}</p>` : ""}
                    <div class="meta" style="margin-bottom:14px">${person(a.author_name, a.author_handle)} &middot; ${day(a.published_at)} &middot; ${mins(words)} min read</div>
          ${shareRow(a.title, `${links.news}/a/${slug}`)}
          <div class="text">${renderBody(a.body)}</div>
          ${a.editor_name ? `<p class="credit">Edited by ${person(a.editor_name, a.editor_handle)}</p>` : ""}</article>
           ${commentsView(cm.results, user, slug, url.searchParams.get("c") === "slow", url.searchParams.get("r") === "1")}`,
        head
      )
    );
  }

    return notFound();
};