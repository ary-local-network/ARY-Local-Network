import { html, redirect, notFound, esc } from "./util.js";
import { doc } from "./pages.js";
import { atLeast } from "./roles.js";
import { renderBody, ARTCSS } from "./format.js";

const X = `<style>${ARTCSS}
.site{max-width:760px;margin:0 auto;padding:24px 20px 80px}
.story{padding:20px 0;border-bottom:1px solid #20202a}
.thumb{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;margin-bottom:12px;display:block}
.story h3{font-size:1.3rem}.story h3 a{color:#fff;text-decoration:none}
.story p{margin-top:8px;color:#d1d5db;line-height:1.5}
.meta{color:#9ca3af;font-size:.85rem;margin-top:8px}
.cover{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;margin-bottom:20px;display:block}
.art h1{font-size:clamp(1.8rem,5vw,2.6rem);line-height:1.2}
.art .lede{margin:14px 0 6px;font-size:1.2rem;color:#d1d5db;line-height:1.5}
.soon{text-align:center;padding:80px 0;color:#9ca3af}
.cform{margin:16px 0}
.cform textarea{width:100%;font:inherit;background:#15151c;color:#fff;border:1px solid #33333f;border-radius:6px;padding:10px;margin-bottom:8px}
.cm{padding:14px 0;border-bottom:1px solid #20202a}
.cm .by{font-size:.85rem;color:#9ca3af}
.cm p{margin-top:6px;line-height:1.6;white-space:pre-wrap}
</style>`;

const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const meta = (p, c) => `<meta property="${p}" content="${esc(c)}">`;

const frame = (title, inner, head = "") => doc(title, `${X}<div class="site">${inner}</div>`, head);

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

export async function newsRoute(url, env, user, links) {
  const PAGE = 20;

  if (url.pathname === "/") {
    const page = Math.max(0, parseInt(url.searchParams.get("page") || "0", 10) || 0);
    const { results } = await env.DB
      .prepare(
        `SELECT a.slug, a.title, a.summary, a.cover, a.published_at, u.name AS author_name
         FROM articles a LEFT JOIN users u ON u.email = a.author_email
         WHERE a.status = 'published' ORDER BY a.published_at DESC LIMIT ? OFFSET ?`
      )
      .bind(PAGE + 1, page * PAGE)
      .all();
    const items = results.slice(0, PAGE);
    const list = items.length
      ? items
          .map(
            (r) => `<div class="story">
            ${r.cover ? `<a href="/a/${esc(r.slug)}"><img class="thumb" src="/m/${esc(r.cover)}" alt="" loading="lazy"></a>` : ""}
            <h3 dir="auto"><a href="/a/${esc(r.slug)}">${esc(r.title)}</a></h3>
            ${r.summary ? `<p dir="auto">${esc(r.summary)}</p>` : ""}
            <div class="meta">${esc(r.author_name || "ARY News")} &middot; ${day(r.published_at)}</div></div>`
          )
          .join("")
      : `<div class="soon"><h2>Something new is coming soon.</h2></div>`;
    const pager = `<div class="pager">${page > 0 ? `<a href="?page=${page - 1 || ""}">&larr; Newer</a>` : ""}
      ${results.length > PAGE ? `<a href="?page=${page + 1}">Older &rarr;</a>` : ""}</div>`;
    const head = meta("og:type", "website") + meta("og:site_name", "ARY News") + meta("og:title", "ARY News") + meta("og:url", links.news);
    return html(frame("ARY News", list + pager, head));
  }

  const m = url.pathname.match(/^\/a\/([a-z0-9-]{1,80})$/);
  if (m) {
    const slug = m[1];
    const [ar, cm] = await env.DB.batch([
      env.DB
        .prepare(
          `SELECT a.title, a.summary, a.body, a.cover, a.published_at, u.name AS author_name
           FROM articles a LEFT JOIN users u ON u.email = a.author_email
           WHERE a.slug = ? AND a.status = 'published'`
        )
        .bind(slug),
      env.DB
        .prepare(
          `SELECT c.id, c.body, c.created_at, c.author_email, u.name
           FROM comments c JOIN articles a ON a.id = c.article_id
           LEFT JOIN users u ON u.email = c.author_email
           WHERE a.slug = ? AND a.status = 'published' ORDER BY c.created_at, c.id LIMIT 200`
        )
        .bind(slug),
    ]);
    const a = ar.results[0];
    if (!a) return notFound();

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
          ${a.cover ? `<img class="cover" src="/m/${esc(a.cover)}" alt="">` : ""}
          <h1 dir="auto">${esc(a.title)}</h1>
          ${a.summary ? `<p class="lede" dir="auto">${esc(a.summary)}</p>` : ""}
          <div class="meta" style="margin-bottom:24px">${esc(a.author_name || "ARY News")} &middot; ${day(a.published_at)}</div>
          <div class="text">${renderBody(a.body)}</div></article>
         ${commentsView(cm.results, user, slug, url.searchParams.get("c") === "slow")}`,
        head
      )
    );
  }

  return redirect("/");
}