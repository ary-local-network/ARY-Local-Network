import { html, notFound, esc } from "./util.js";
import { doc, consoleTabs } from "./pages.js";

const fmtSecs = (s) => {
  if (!s) return "—";
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
const fmtTime = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never");

export async function statsPage(env) {
  const [authors, top] = await env.DB.batch([
    env.DB.prepare(
      `WITH v AS (
         SELECT article_id, COUNT(*) AS views,
                SUM(CASE WHEN secs >= 5 THEN secs ELSE 0 END) AS eng,
                SUM(CASE WHEN secs >= 5 THEN 1 ELSE 0 END) AS eng_n
         FROM view_events GROUP BY article_id)
       SELECT COALESCE(NULLIF(u.display_name,''), u.name, a.author_email) AS name,
              COUNT(*) AS stories,
              SUM(COALESCE(v.views,0)) AS views,
              SUM(COALESCE(v.eng,0)) AS eng,
              SUM(COALESCE(v.eng_n,0)) AS eng_n
       FROM articles a LEFT JOIN v ON v.article_id = a.id LEFT JOIN users u ON u.email = a.author_email
       WHERE a.status = 'published' GROUP BY a.author_email ORDER BY views DESC`
    ),
    env.DB.prepare(
      `SELECT a.title, COUNT(v.id) AS views, COUNT(DISTINCT v.vid) AS readers,
              AVG(CASE WHEN v.secs >= 5 THEN v.secs END) AS avg_secs
       FROM articles a LEFT JOIN view_events v ON v.article_id = a.id
       WHERE a.status = 'published' GROUP BY a.id ORDER BY views DESC LIMIT 20`
    ),
  ]);

  const arows = authors.results
    .map((r) => `<tr><td>${esc(r.name)}</td><td>${r.stories}</td><td>${r.views}</td><td>${fmtSecs(r.eng_n ? r.eng / r.eng_n : 0)}</td></tr>`)
    .join("");
  const trows = top.results
    .map((r) => `<tr><td dir="auto" style="white-space:normal">${esc(r.title)}</td><td>${r.views}</td><td>${r.readers}</td><td>${fmtSecs(r.avg_secs)}</td></tr>`)
    .join("");

  return html(
    doc("Console", `<div class="wrap">${consoleTabs("stats")}
<h2>By journalist</h2>
<div class="tablewrap"><table><tr><th>Journalist</th><th>Stories</th><th>Views</th><th>Avg read</th></tr>
${arows || `<tr><td colspan="4" class="dim">No data yet.</td></tr>`}</table></div>
<h2 style="margin-top:32px">Top stories</h2>
<div class="tablewrap"><table><tr><th>Story</th><th>Views</th><th>Readers</th><th>Avg read</th></tr>
${trows || `<tr><td colspan="4" class="dim">No data yet.</td></tr>`}</table></div>
<p class="dim" style="margin-top:12px;font-size:.85rem">Average read time only counts visits of 5 seconds or more. Readers = distinct devices.</p></div>`)
  );
}

export async function linksPage(env) {
  const { results } = await env.DB
    .prepare(
      `SELECT l.id, l.label, l.created_by, a.title,
              COUNT(c.id) AS clicks, COUNT(DISTINCT c.vid) AS devices, MAX(c.at) AS last_at
       FROM links l JOIN articles a ON a.id = l.article_id LEFT JOIN link_clicks c ON c.link_id = l.id
       GROUP BY l.id ORDER BY COALESCE(MAX(c.at), l.created_at) DESC LIMIT 200`
    )
    .all();
  const rows = results
    .map(
      (r) => `<tr><td><a href="/links/${r.id}">${esc(r.label || "Untitled link")}</a></td>
      <td dir="auto" style="white-space:normal">${esc(r.title)}</td><td>${r.clicks}</td><td>${r.devices}</td>
      <td class="dim">${fmtTime(r.last_at)}</td><td class="dim">${esc(r.created_by)}</td></tr>`
    )
    .join("");
  return html(
    doc("Console", `<div class="wrap">${consoleTabs("links")}<h2>Tracked share links</h2>
<div class="tablewrap"><table><tr><th>Label</th><th>Story</th><th>Clicks</th><th>Devices</th><th>Last click</th><th>Created by</th></tr>
${rows || `<tr><td colspan="6" class="dim">No links yet. Create them from a published story in the studio.</td></tr>`}</table></div></div>`)
  );
}

export async function linkPage(env, id) {
  const l = await env.DB
    .prepare("SELECT l.id, l.label, a.title FROM links l JOIN articles a ON a.id = l.article_id WHERE l.id = ?")
    .bind(id).first();
  if (!l) return notFound();
  const { results } = await env.DB
    .prepare(
      `SELECT c.at, c.vid, c.country, c.device, c.browser, c.os, c.referrer, c.user_email,
              COALESCE(NULLIF(u.display_name,''), u.name) AS uname
       FROM link_clicks c LEFT JOIN users u ON u.email = c.user_email
       WHERE c.link_id = ? ORDER BY c.at DESC, c.id DESC LIMIT 300`
    )
    .bind(id).all();
  const per = {};
  for (const r of results) per[r.vid] = (per[r.vid] || 0) + 1;
  const rows = results
    .map(
      (r) => `<tr><td class="dim">${fmtTime(r.at)}</td><td><code>${esc(r.vid.slice(0, 6))}</code></td><td>${per[r.vid]}</td>
      <td>${r.user_email ? `${esc(r.uname || "")} <span class="dim">(${esc(r.user_email)})</span>` : `<span class="dim">anonymous</span>`}</td>
      <td>${esc(r.device)} &middot; ${esc(r.browser)} &middot; ${esc(r.os)}</td><td>${esc(r.country || "—")}</td>
      <td class="dim">${esc(r.referrer || "direct")}</td></tr>`
    )
    .join("");
  return html(
    doc("Console", `<div class="wrap">${consoleTabs("links")}
<h2 dir="auto">${esc(l.label || "Untitled link")}</h2><p class="dim" dir="auto" style="margin:6px 0 16px">${esc(l.title)}</p>
<div class="tablewrap"><table><tr><th>Time</th><th>Device</th><th>Clicks from device</th><th>Who</th><th>Browser</th><th>Country</th><th>From</th></tr>
${rows || `<tr><td colspan="7" class="dim">No clicks yet.</td></tr>`}</table></div>
<p class="dim" style="margin-top:12px;font-size:.85rem">A device is a cookie ID. Clearing cookies or switching browsers looks like a new device, and WhatsApp's in-app browser keeps its own cookies. "Who" only appears if the clicker was signed in. Link-preview bots are not counted.</p></div>`)
  );
}
