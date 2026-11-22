const X = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));

const send = (body, type, age = 3600) =>
  new Response(body, { headers: { "content-type": type, "cache-control": `public, max-age=${age}` } });

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b0b0f"/><path d="M32 12 L50 52 H40 L32 33 L24 52 H14 Z" fill="#e11d2e"/></svg>`;

export const favicon = () => send(SVG, "image/svg+xml", 86400);

export function robots(host, base, links) {
  const closed = host === `console.${base}` || host === `studio.${base}`;
  const body = closed
    ? "User-agent: *\nDisallow: /\n"
    : "User-agent: *\nAllow: /\nDisallow: /s/\nDisallow: /search\nDisallow: /login\n" +
      (host === `news.${base}` ? `\nSitemap: ${links.news}/sitemap.xml\n` : "");
  return send(body, "text/plain;charset=UTF-8");
}

export async function sitemap(env, links) {
  const [a, c, u] = await env.DB.batch([
    env.DB.prepare(
      "SELECT slug, updated_at, published_at FROM articles WHERE status = 'published' ORDER BY published_at DESC LIMIT 5000"
    ),
    env.DB.prepare("SELECT slug FROM categories ORDER BY position"),
    env.DB.prepare("SELECT handle FROM users WHERE handle IS NOT NULL AND status = 'active' AND role != 'viewer'"),
  ]);
  const iso = (t) => new Date(t * 1000).toISOString();
  const entry = (loc, lastmod) =>
    `<url><loc>${X(loc)}</loc>${lastmod ? `<lastmod>${iso(lastmod)}</lastmod>` : ""}</url>`;
  const body = [
    entry(`${links.news}/`, a.results[0] && (a.results[0].updated_at || a.results[0].published_at)),
    ...c.results.map((r) => entry(`${links.news}/section/${r.slug}`)),
    ...u.results.map((r) => entry(`${links.news}/by/${r.handle}`)),
    ...a.results.map((r) => entry(`${links.news}/a/${r.slug}`, r.updated_at || r.published_at)),
    entry(`${links.news}/privacy`),
    entry(`${links.news}/terms`),
  ].join("");
  return send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`,
    "application/xml;charset=UTF-8",
    600
  );
}

export async function rss(env, links) {
  const { results } = await env.DB
    .prepare(
      `SELECT a.slug, a.title, a.summary, a.published_at, c.name AS cat
       FROM articles a LEFT JOIN categories c ON c.id = a.category_id
       WHERE a.status = 'published' ORDER BY a.published_at DESC LIMIT 30`
    )
    .all();
  const items = results
    .map((r) => {
      const link = `${links.news}/a/${r.slug}`;
      return `<item><title>${X(r.title)}</title><link>${X(link)}</link><guid isPermaLink="true">${X(link)}</guid>` +
        `<pubDate>${new Date(r.published_at * 1000).toUTCString()}</pubDate>` +
        (r.cat ? `<category>${X(r.cat)}</category>` : "") +
        (r.summary ? `<description>${X(r.summary)}</description>` : "") +
        `</item>`;
    })
    .join("");
  const built = (results[0] ? new Date(results[0].published_at * 1000) : new Date()).toUTCString();
  return send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>` +
      `<title>ARY News</title><link>${links.news}/</link><description>Latest stories from ARY News</description>` +
      `<language>en</language><lastBuildDate>${built}</lastBuildDate>` +
      `<atom:link href="${links.news}/rss.xml" rel="self" type="application/rss+xml"/>${items}</channel></rss>`,
    "application/rss+xml;charset=UTF-8",
    300
  );
}
