import { getCookie, cookie, notFound } from "./util.js";

const VID = /^[a-f0-9]{24}$/;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|embed|curl|wget|python|headless|monitor|uptime|lighthouse/i;
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const isBot = (ua) => !ua || BOT.test(ua);

function parseUA(ua) {
  const device = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop";
  const browser = /FBAN|FBAV/.test(ua) ? "Facebook app" : /Instagram/.test(ua) ? "Instagram app"
    : /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows"
    : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Other";
  return { device, browser, os };
}

// Stable per-device ID in a first-party cookie (host-only, 1 year).
function visitor(request) {
  const have = getCookie(request, "vid");
  if (have && VID.test(have)) return { vid: have, set: null };
  const vid = hex(12);
  return { vid, set: cookie("vid", vid, 60 * 60 * 24 * 365) };
}

// Coarse header hash, a second signal for when cookies are cleared.
async function fingerprint(request) {
  const s = [request.headers.get("user-agent"), request.headers.get("accept-language"), request.cf?.country].join("|");
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const okOrigin = (request, url) => {
  const o = request.headers.get("origin");
  return !o || o === url.origin;
};

const json = (obj, headers = {}) =>
  new Response(JSON.stringify(obj), {
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

export async function recordView(request, url, env) {
  if (!okOrigin(request, url)) return notFound();
  if (isBot(request.headers.get("user-agent") || "")) return json({});
  const slug = String((await request.formData()).get("a") || "");
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return json({});
  const a = await env.DB
    .prepare("SELECT id FROM articles WHERE slug = ? AND status = 'published'").bind(slug).first();
  if (!a) return json({});
  const v = visitor(request);
  const r = await env.DB
    .prepare("INSERT INTO view_events (article_id, vid) VALUES (?, ?)").bind(a.id, v.vid).run();
  return json({ id: r.meta.last_row_id }, v.set ? { "set-cookie": v.set } : {});
}

export async function recordTime(request, url, env) {
  if (!okOrigin(request, url)) return notFound();
  const f = await request.formData();
  const id = parseInt(String(f.get("id") || ""), 10);
  const s = Math.min(1800, Math.max(0, parseInt(String(f.get("s") || ""), 10) || 0));
  const vid = getCookie(request, "vid");
  if (id && s && vid && VID.test(vid)) {
    await env.DB
      .prepare("UPDATE view_events SET secs = MIN(secs + ?, 3600) WHERE id = ? AND vid = ?")
      .bind(s, id, vid).run();
  }
  return new Response(null, { status: 204 });
}

// news.<base>/s/<code>: log the click, then redirect to the story.
export async function trackedLink(request, url, env, user, ctx) {
  const m = url.pathname.match(/^\/s\/([a-z0-9]{4,12})$/);
  if (!m) return notFound();
  const l = await env.DB
    .prepare("SELECT l.id, a.slug FROM links l JOIN articles a ON a.id = l.article_id WHERE l.code = ? AND a.status = 'published'")
    .bind(m[1]).first();
  if (!l) return notFound();

  const headers = new Headers({ Location: `${url.origin}/a/${l.slug}`, "cache-control": "no-store" });
  const ua = request.headers.get("user-agent") || "";
  if (!isBot(ua)) {
    const v = visitor(request);
    if (v.set) headers.append("Set-Cookie", v.set);
    const p = parseUA(ua);
    let ref = "";
    try { ref = new URL(request.headers.get("referer") || "").hostname; } catch {}
    const fp = await fingerprint(request);
    ctx.waitUntil(
      env.DB
        .prepare(
          `INSERT INTO link_clicks (link_id, vid, fp, user_email, country, device, browser, os, referrer)
           VALUES (?,?,?,?,?,?,?,?,?)`
        )
        .bind(l.id, v.vid, fp, user ? user.email : null, request.cf?.country || "", p.device, p.browser, p.os, ref)
        .run()
    );
  }
  return new Response(null, { status: 302, headers });
}
