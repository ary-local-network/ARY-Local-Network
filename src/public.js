import { html, redirect, notFound, esc } from "./util.js";
import { doc } from "./pages.js";
import { atLeast } from "./roles.js";

const X = `<style>
.site{max-width:760px;margin:0 auto;padding:24px 20px 80px}
.mast{display:flex;justify-content:space-between;align-items:center;margin-bottom:32px;flex-wrap:wrap;gap:12px}
.logo{font-size:1.6rem;font-weight:700;text-decoration:none;color:#fff;letter-spacing:-.02em}
.who{font-size:.85rem;color:#9ca3af;display:flex;gap:14px;align-items:center}
.story{padding:20px 0;border-bottom:1px solid #20202a}
.story h3{font-size:1.3rem}.story h3 a{color:#fff;text-decoration:none}
.story p{margin-top:8px;color:#d1d5db;line-height:1.5}
.meta{color:#9ca3af;font-size:.85rem;margin-top:8px}
.art h1{font-size:clamp(1.8rem,5vw,2.6rem);line-height:1.2}
.art .lede{margin:14px 0 6px;font-size:1.2rem;color:#d1d5db;line-height:1.5}
.art .text p{margin:0 0 1.1em;line-height:1.75;font-size:1.1rem;color:#e5e7eb}
.soon{text-align:center;padding:80px 0;color:#9ca3af}
</style>`;

const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const paras = (t) =>
  t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p dir="auto">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

function frame(title, user, links, inner) {
  const who = user
    ? `<span>${esc(user.email)} &middot; ${esc(user.role)}</span>
       ${atLeast(user, "journalist") ? `<a href="${links.studio}">Studio</a>` : ""}
       ${atLeast(user, "manager") ? `<a href="${links.console}">Console</a>` : ""}
       <form method="post" action="/logout"><button class="link">Sign out</button></form>`
    : `<a href="/login">Sign in</a>`;
  return doc(title, `${X}<div class="site">
<div class="mast"><a class="logo" href="/">ARY <span class="accent">News</span></a><div class="who">${who}</div></div>${inner}</div>`);
}

export async function newsRoute(url, env, user, links) {
  const PAGE = 20;

  if (url.pathname === "/") {
    const page = Math.max(0, parseInt(url.searchParams.get("page") || "0", 10) || 0);
    const { results } = await env.DB
      .prepare(
        `SELECT a.slug, a.title, a.summary, a.published_at, u.name AS author_name
         FROM articles a LEFT JOIN users u ON u.email = a.author_email
         WHERE a.status = 'published' ORDER BY a.published_at DESC LIMIT ? OFFSET ?`
      )
      .bind(PAGE + 1, page * PAGE)
      .all();
    const items = results.slice(0, PAGE);
    const list = items.length
      ? items
          .map(
            (r) => `<div class="story"><h3 dir="auto"><a href="/a/${esc(r.slug)}">${esc(r.title)}</a></h3>
            ${r.summary ? `<p dir="auto">${esc(r.summary)}</p>` : ""}
            <div class="meta">${esc(r.author_name || "ARY News")} &middot; ${day(r.published_at)}</div></div>`
          )
          .join("")
      : `<div class="soon"><h2>Something new is coming soon.</h2></div>`;
    const pager = `<div class="pager">${page > 0 ? `<a href="?page=${page - 1 || ""}">&larr; Newer</a>` : ""}
      ${results.length > PAGE ? `<a href="?page=${page + 1}">Older &rarr;</a>` : ""}</div>`;
    return html(frame("ARY News", user, links, list + pager));
  }

  const m = url.pathname.match(/^\/a\/([a-z0-9-]{1,80})$/);
  if (m) {
    const a = await env.DB
      .prepare(
        `SELECT a.title, a.summary, a.body, a.published_at, u.name AS author_name
         FROM articles a LEFT JOIN users u ON u.email = a.author_email
         WHERE a.slug = ? AND a.status = 'published'`
      )
      .bind(m[1])
      .first();
    if (!a) return notFound();
    return html(
      frame(`${a.title} | ARY News`, user, links, `<article class="art">
        <h1 dir="auto">${esc(a.title)}</h1>
        ${a.summary ? `<p class="lede" dir="auto">${esc(a.summary)}</p>` : ""}
        <div class="meta" style="margin-bottom:24px">${esc(a.author_name || "ARY News")} &middot; ${day(a.published_at)}</div>
        <div class="text">${paras(a.body)}</div></article>`)
    );
  }

  return redirect("/");
}
