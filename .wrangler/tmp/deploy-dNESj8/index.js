var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/util.js
var enc = new TextEncoder();
var b64u = /* @__PURE__ */ __name((buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "b64u");
var b64uToBytes = /* @__PURE__ */ __name((s) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  s += "=".repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}, "b64uToBytes");
var esc = /* @__PURE__ */ __name((s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), "esc");
var hmacKey = /* @__PURE__ */ __name((secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]), "hmacKey");
function getCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}
__name(getCookie, "getCookie");
var cookie = /* @__PURE__ */ __name((name, value, maxAge, domain) => `${name}=${value}; Path=/;${domain ? ` Domain=${domain};` : ""} HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`, "cookie");
var html = /* @__PURE__ */ __name((body, status = 200) => new Response(body, {
  status,
  headers: {
    "content-type": "text/html;charset=UTF-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  }
}), "html");
var redirect = /* @__PURE__ */ __name((location, cookies = []) => {
  const h = new Headers({ Location: location });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers: h });
}, "redirect");
var notFound = /* @__PURE__ */ __name(() => html("<!DOCTYPE html><title>Not found</title>", 404), "notFound");
var sameOrigin = /* @__PURE__ */ __name((request, url) => request.headers.get("origin") === url.origin, "sameOrigin");

// src/auth.js
var TTL = 60 * 60 * 24 * 7;
var SUBS = ["news", "console", "studio"];
var cd = /* @__PURE__ */ __name((env) => `.${env.BASE_DOMAIN}`, "cd");
var dec = new TextDecoder();
async function signSession(payload, secret) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${b64u(sig)}`;
}
__name(signSession, "signSession");
async function readUser(request, env) {
  const raw = getCookie(request, "session");
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(env.SESSION_SECRET),
      b64uToBytes(sig),
      enc.encode(body)
    );
    if (!ok) return null;
    const data = JSON.parse(dec.decode(b64uToBytes(body)));
    if (!data.exp || data.exp < Date.now() / 1e3) return null;
    const u = await env.DB.prepare("SELECT email, name, role, status FROM users WHERE email = ?").bind(String(data.email).toLowerCase()).first();
    return u && u.status === "active" ? u : null;
  } catch {
    return null;
  }
}
__name(readUser, "readUser");
async function googleKeys(fresh) {
  const r = await fetch(
    "https://www.googleapis.com/oauth2/v3/certs",
    fresh ? {} : { cf: { cacheTtl: 3600, cacheEverything: true } }
  );
  if (!r.ok) throw new Error("jwks fetch failed");
  return (await r.json()).keys || [];
}
__name(googleKeys, "googleKeys");
async function verifyIdToken(idToken) {
  const [h, p, s] = String(idToken || "").split(".");
  if (!h || !p || !s) throw new Error("malformed token");
  const header = JSON.parse(dec.decode(b64uToBytes(h)));
  if (header.alg !== "RS256") throw new Error("unexpected alg");
  let jwk = (await googleKeys(false)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("unknown key id");
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uToBytes(s), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error("bad signature");
  const claims = JSON.parse(dec.decode(b64uToBytes(p)));
  if (!claims.exp || claims.exp < Date.now() / 1e3 - 30) throw new Error("token expired");
  return claims;
}
__name(verifyIdToken, "verifyIdToken");
function login(url, env) {
  const state = b64u(crypto.getRandomValues(new Uint8Array(24)));
  const nonce = b64u(crypto.getRandomValues(new Uint8Array(24)));
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `https://news.${env.BASE_DOMAIN}/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account"
  });
  return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, [
    cookie("oauth_state", state, 600, cd(env)),
    cookie("oauth_nonce", nonce, 600, cd(env)),
    cookie("oauth_next", url.hostname, 600, cd(env))
  ]);
}
__name(login, "login");
async function callback(request, url, env) {
  const clears = [
    cookie("oauth_state", "", 0, cd(env)),
    cookie("oauth_nonce", "", 0, cd(env)),
    cookie("oauth_next", "", 0, cd(env))
  ];
  const fail = /* @__PURE__ */ __name((why, extra = "") => {
    console.log("AUTH FAIL:", why, extra);
    return redirect("/", clears);
  }, "fail");
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return fail("google error", url.searchParams.get("error"));
  if (!code || !state) return fail("missing code/state");
  if (state !== getCookie(request, "oauth_state")) return fail("state cookie mismatch");
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `https://news.${env.BASE_DOMAIN}/auth/callback`,
      grant_type: "authorization_code"
    })
  });
  if (!tokenRes.ok) return fail("token exchange", await tokenRes.text());
  let claims;
  try {
    const { id_token } = await tokenRes.json();
    claims = await verifyIdToken(id_token);
  } catch (e) {
    return fail("id_token verify", String(e && e.message || e));
  }
  const email = String(claims.email || "").toLowerCase();
  const verified = claims.email_verified === true || claims.email_verified === "true";
  const issOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issOk) return fail("iss mismatch", claims.iss);
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return fail("aud mismatch", claims.aud);
  if (!claims.nonce || claims.nonce !== getCookie(request, "oauth_nonce")) return fail("nonce mismatch");
  if (!email || !verified) return fail("email missing/unverified", email);
  await env.DB.prepare(
    `INSERT INTO users (email, name, role, last_login)
       VALUES (?, ?, 'viewer', strftime('%s','now'))
       ON CONFLICT(email) DO UPDATE SET name = excluded.name, last_login = excluded.last_login`
  ).bind(email, String(claims.name || "")).run();
  const row = await env.DB.prepare("SELECT status FROM users WHERE email = ?").bind(email).first();
  if (!row || row.status !== "active") return fail("blocked user", email);
  const session = await signSession(
    { email, exp: Math.floor(Date.now() / 1e3) + TTL },
    env.SESSION_SECRET
  );
  const nextHost = getCookie(request, "oauth_next");
  const allowed = SUBS.map((s) => `${s}.${env.BASE_DOMAIN}`);
  const dest = `https://${allowed.includes(nextHost) ? nextHost : allowed[0]}/`;
  return redirect(dest, [...clears, cookie("session", session, TTL, cd(env))]);
}
__name(callback, "callback");
var logout = /* @__PURE__ */ __name((env) => redirect("/", [cookie("session", "", 0, cd(env))]), "logout");

// src/roles.js
var ROLES = ["viewer", "journalist", "editor", "manager", "admin"];
var RANK = Object.fromEntries(ROLES.map((r, i) => [r, i]));
var atLeast = /* @__PURE__ */ __name((u, role) => !!u && RANK[u.role] >= RANK[role], "atLeast");
var canManage = /* @__PURE__ */ __name((actor, target, newRole) => {
  if (!atLeast(actor, "manager") || actor.email === target.email) return false;
  if (actor.role === "admin") return true;
  if (RANK[target.role] >= RANK[actor.role]) return false;
  return newRole === void 0 || RANK[newRole] < RANK[actor.role];
}, "canManage");
var assignable = /* @__PURE__ */ __name((actor) => actor.role === "admin" ? ROLES : ROLES.filter((r) => RANK[r] < RANK[actor.role]), "assignable");

// src/pages.js
var CSS = `
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,-apple-system,sans-serif;background:#0b0b0f;color:#fff}
a{color:#9ca3af}
.accent{color:#e11d2e}
.dim{color:#9ca3af}
button,select,input{font:inherit;font-size:.9rem;background:#1f1f29;color:#fff;border:1px solid #33333f;border-radius:6px;padding:5px 10px}
button{cursor:pointer}
button.link{background:none;border:none;color:#9ca3af;text-decoration:underline;padding:0}
button.danger{border-color:#7f1d1d;color:#fca5a5}
.center{min-height:100vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px}
h1{font-size:clamp(2.5rem,8vw,5rem);letter-spacing:-.02em}
.center p{margin-top:16px;font-size:1.25rem;color:#9ca3af}
.bar{position:fixed;bottom:16px;left:0;right:0;text-align:center;font-size:.85rem;color:#9ca3af;display:flex;gap:14px;justify-content:center;align-items:center;flex-wrap:wrap}
.wrap{max-width:1100px;margin:0 auto;padding:32px 20px}
.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}
h2{font-size:1.4rem}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
.chip{padding:4px 12px;border-radius:999px;border:1px solid #33333f;text-decoration:none;font-size:.85rem;color:#d1d5db}
.chip.on{background:#e11d2e;border-color:#e11d2e;color:#fff}
.search{display:flex;gap:8px;margin-bottom:8px}
.search input{flex:1}
.tablewrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{padding:10px 12px;border-bottom:1px solid #20202a;text-align:left;font-size:.9rem;white-space:nowrap}
th{color:#9ca3af;font-weight:500}
tr.blocked td{opacity:.5}
.badge{padding:2px 10px;border-radius:999px;font-size:.78rem;border:1px solid}
.r-admin{color:#fca5a5;border-color:#7f1d1d}.r-manager{color:#fdba74;border-color:#7c2d12}
.r-editor{color:#93c5fd;border-color:#1e3a8a}.r-journalist{color:#86efac;border-color:#14532d}
.r-viewer{color:#9ca3af;border-color:#374151}
.s-blocked{color:#fca5a5;border-color:#7f1d1d}.s-active{color:#86efac;border-color:#14532d}
form.inl{display:inline-flex;gap:6px;margin-right:8px}
.pager{display:flex;gap:16px;margin-top:16px}
`;
var doc = /* @__PURE__ */ __name((title, inner, head = "") => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<title>${esc(title)}</title>${head}<style>${CSS}</style></head><body>${inner}</body></html>`, "doc");
var consoleTabs = /* @__PURE__ */ __name((active) => `<style>.tabs{display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap}.tabs a{padding:6px 14px;border-radius:8px;text-decoration:none;color:#9ca3af;font-size:.95rem}.tabs a.on{background:#1f1f29;color:#fff}</style><div class="tabs">${[
  ["users", "/", "Users"],
  ["stats", "/stats", "Stats"],
  ["links", "/links", "Share links"],
  ["sections", "/sections", "Sections"],
  ["mail", "/mail", "Mail"]
].map(([k, h, l]) => `<a href="${h}"${active === k ? ' class="on"' : ""}>${l}</a>`).join("")}</div>`, "consoleTabs");
function consoleView(me, d) {
  const qs = /* @__PURE__ */ __name((over = {}) => {
    const p = new URLSearchParams();
    const m = { q: d.q, role: d.role, status: d.status, page: d.page > 0 ? d.page : "", ...over };
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : "?";
  }, "qs");
  const hid = /* @__PURE__ */ __name((email) => `<input type="hidden" name="email" value="${esc(email)}"><input type="hidden" name="back" value="${esc(qs())}">`, "hid");
  const fmt4 = /* @__PURE__ */ __name((t) => t ? new Date(t * 1e3).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never", "fmt");
  const chip = /* @__PURE__ */ __name((label, count, over, on) => `<a class="chip${on ? " on" : ""}" href="${esc(qs({ ...over, page: "" }))}">${label} ${count}</a>`, "chip");
  const roleChips = chip("All", d.total, { role: "" }, !d.role) + [...ROLES].reverse().map((r) => chip(r, d.byRole[r] || 0, { role: r }, d.role === r)).join("");
  const statusChips = chip("Any status", d.total, { status: "" }, !d.status) + chip("active", d.total - d.blocked, { status: "active" }, d.status === "active") + chip("blocked", d.blocked, { status: "blocked" }, d.status === "blocked");
  const rows = d.users.map((u) => {
    const self = u.email === me.email;
    const blocked = u.status === "blocked";
    let actions = `<span class="dim">${self ? "you" : "&mdash;"}</span>`;
    if (!self && canManage(me, u)) {
      actions = `<form method="post" action="/role" class="inl" data-ajax data-kind="role">${hid(u.email)}
          <select name="role">${assignable(me).map((r) => `<option${r === u.role ? " selected" : ""}>${r}</option>`).join("")}</select><button>Save</button></form>
          <form method="post" action="/status" class="inl" data-ajax data-kind="status">${hid(u.email)}
          <input type="hidden" name="status" value="${blocked ? "active" : "blocked"}">
          <button class="${blocked ? "" : "danger"}">${blocked ? "Unblock" : "Block"}</button></form>`;
    }
    return `<tr class="${blocked ? "blocked" : ""}">
        <td>${esc(u.email)}</td><td>${esc(u.name)}</td>
        <td><span class="badge r-${esc(u.role)}" data-k="role">${esc(u.role)}</span></td>
        <td><span class="badge s-${esc(u.status)}" data-k="status">${esc(u.status)}</span></td>
        <td class="dim">${fmt4(u.last_login)}</td><td>${actions}</td></tr>`;
  }).join("");
  return doc("Console", `<div class="wrap">
${consoleTabs("users")}
<form class="search" method="post" action="/adduser" style="margin-bottom:16px">
  <input name="email" type="email" placeholder="Pre-add a user by email" required>
  <select name="role">${assignable(me).map((r) => `<option${r === "viewer" ? " selected" : ""}>${r}</option>`).join("")}</select>
  <button>Add</button></form>
<form class="search" method="get" action="/">
  <input name="q" value="${esc(d.q)}" placeholder="Search email or name">
  <input type="hidden" name="role" value="${esc(d.role)}"><input type="hidden" name="status" value="${esc(d.status)}">
  <button>Search</button></form>
<div class="chips">${roleChips}</div><div class="chips">${statusChips}</div>
<div class="tablewrap"><table>
<tr><th>Email</th><th>Name</th><th>Role</th><th>Status</th><th>Last login</th><th>Actions</th></tr>
${rows || `<tr><td colspan="6" class="dim">No users match.</td></tr>`}</table></div>
<div class="pager">
  ${d.page > 0 ? `<a href="${esc(qs({ page: d.page - 1 || "" }))}">&larr; Newer</a>` : ""}
  ${d.hasNext ? `<a href="${esc(qs({ page: d.page + 1 }))}">Older &rarr;</a>` : ""}
</div></div>`);
}
__name(consoleView, "consoleView");

// src/format.js
var IMG = /^!\[([^\]]*)\]\((\/m\/[a-f0-9]{24}\.(?:jpg|png|webp))\)$/;
var inline = /* @__PURE__ */ __name((s) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener nofollow">$1</a>').replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>"), "inline");
function renderBody(text) {
  return String(text).replace(/\r\n?/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((block) => {
    const img = block.match(IMG);
    if (img) {
      return `<figure><img src="${img[2]}" alt="${esc(img[1])}" loading="lazy">${img[1] ? `<figcaption dir="auto">${inline(img[1])}</figcaption>` : ""}</figure>`;
    }
    const lines = block.split("\n");
    if (lines.length === 1) {
      const h = block.match(/^(#{1,2})\s+(.+)$/);
      if (h) {
        const n = h[1].length + 1;
        return `<h${n} dir="auto">${inline(h[2])}</h${n}>`;
      }
    }
    if (lines.every((l) => /^>/.test(l)))
      return `<blockquote dir="auto">${lines.map((l) => inline(l.replace(/^>\s?/, ""))).join("<br>")}</blockquote>`;
    if (lines.every((l) => /^-\s+/.test(l)))
      return `<ul dir="auto">${lines.map((l) => `<li>${inline(l.replace(/^-\s+/, ""))}</li>`).join("")}</ul>`;
    return `<p dir="auto">${lines.map((l) => inline(l)).join("<br>")}</p>`;
  }).join("");
}
__name(renderBody, "renderBody");
var ARTCSS = `
.art .text p{margin:0 0 1.1em;line-height:1.75;font-size:1.1rem;color:#e5e7eb}
.art .text h2{font-size:1.5rem;margin:1.6em 0 .6em}
.art .text h3{font-size:1.2rem;margin:1.4em 0 .5em}
.art .text blockquote{border-inline-start:3px solid #e11d2e;padding:2px 16px;margin:0 0 1.1em;color:#d1d5db;font-style:italic;line-height:1.7}
.art .text ul{margin:0 0 1.1em;padding-inline-start:1.4em;line-height:1.75}
.art .text a{color:#fca5a5}
.art figure{margin:1.6em 0}
.art figure img{width:100%;height:auto;border-radius:8px;display:block}
.art figcaption{margin-top:8px;font-size:.85rem;color:#9ca3af;text-align:center}
`;

// src/public.js
var DN = "COALESCE(NULLIF(u.display_name,''), u.name)";
var WORDS = "(LENGTH(a.body) - LENGTH(REPLACE(a.body, ' ', '')) + 1)";
var SEL = `a.slug, a.title, a.summary, a.cover, a.published_at, ${WORDS} AS words,
  ${DN} AS author_name, u.handle AS author_handle, c.name AS cat_name, c.slug AS cat_slug`;
var FROM = `FROM articles a LEFT JOIN users u ON u.email = a.author_email
  LEFT JOIN categories c ON c.id = a.category_id`;
var catsQ = /* @__PURE__ */ __name((env) => env.DB.prepare("SELECT slug, name FROM categories ORDER BY position, name"), "catsQ");
var X = `<style>${ARTCSS}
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
var day = /* @__PURE__ */ __name((t) => new Date(t * 1e3).toISOString().slice(0, 10), "day");
var meta = /* @__PURE__ */ __name((p, c) => `<meta property="${p}" content="${esc(c)}">`, "meta");
var mins = /* @__PURE__ */ __name((w) => Math.max(1, Math.round((w || 0) / 200)), "mins");
var pageNum = /* @__PURE__ */ __name((url) => Math.max(0, parseInt(url.searchParams.get("page") || "0", 10) || 0), "pageNum");
var person = /* @__PURE__ */ __name((name, handle) => handle ? `<a href="/by/${esc(handle)}">${esc(name || "ARY News")}</a>` : esc(name || "ARY News"), "person");
var kicker = /* @__PURE__ */ __name((r) => r.cat_slug ? `<a class="kicker" href="/section/${esc(r.cat_slug)}">${esc(r.cat_name)}</a>` : "", "kicker");
var frame = /* @__PURE__ */ __name((title, inner, head = "") => doc(
  title,
  `${X}<div class="site">${inner}<p class="dim" style="margin-top:48px;font-size:.85rem"><a href="/privacy">Privacy</a> &middot; <a href="/terms">Terms</a> &middot; <a href="/rss.xml">RSS</a></p></div>`,
  head
), "frame");
var bar = /* @__PURE__ */ __name((cats, active, q = "") => `<div class="secbar"><a href="/"${active === "" ? ' class="on"' : ""}>Latest</a>${cats.map((c) => `<a href="/section/${esc(c.slug)}"${active === c.slug ? ' class="on"' : ""}>${esc(c.name)}</a>`).join("")}</div>
<form class="sbox" method="get" action="/search"><input name="q" value="${esc(q)}" placeholder="Search stories" maxlength="100" dir="auto"><button>Search</button></form>`, "bar");
var pager = /* @__PURE__ */ __name((page, hasNext, href) => `<div class="pager">${page > 0 ? `<a href="${esc(href(page - 1))}">&larr; Newer</a>` : ""}${hasNext ? `<a href="${esc(href(page + 1))}">Older &rarr;</a>` : ""}</div>`, "pager");
var plainHref = /* @__PURE__ */ __name((n) => n ? `?page=${n}` : "?", "plainHref");
var byline = /* @__PURE__ */ __name((r) => `${person(r.author_name, r.author_handle)} &middot; ${day(r.published_at)} &middot; ${mins(r.words)} min read`, "byline");
var card = /* @__PURE__ */ __name((r, showAuthor = true) => `<div class="story">
  ${r.cover ? `<a href="/a/${esc(r.slug)}"><img class="thumb" src="/m/${esc(r.cover)}" alt="" loading="lazy"></a>` : ""}
  ${kicker(r)}
  <h3 dir="auto"><a href="/a/${esc(r.slug)}">${esc(r.title)}</a></h3>
  ${r.summary ? `<p dir="auto">${esc(r.summary)}</p>` : ""}
  <div class="meta">${showAuthor ? byline(r) : `${day(r.published_at)} &middot; ${mins(r.words)} min read`}</div></div>`, "card");
var heroCard = /* @__PURE__ */ __name((r) => `<div class="hero">
  ${r.cover ? `<a href="/a/${esc(r.slug)}"><img class="thumb" src="/m/${esc(r.cover)}" alt=""></a>` : ""}
  ${kicker(r)}
  <h2 dir="auto"><a href="/a/${esc(r.slug)}">${esc(r.title)}</a></h2>
  ${r.summary ? `<p dir="auto">${esc(r.summary)}</p>` : ""}
  <div class="meta">${byline(r)}</div></div>`, "heroCard");
function commentsView(list, user, slug, slow, reported) {
  const items = list.map((c) => {
    const mine = user && c.author_email === user.email;
    const del = user && (mine || atLeast(user, "editor")) ? `<form method="post" action="/c/${c.id}/delete" style="display:inline"><button class="link">Delete</button></form>` : "";
    const rep = user && !mine ? `<form method="post" action="/c/${c.id}/report" style="display:inline"><button class="link">Report</button></form>` : "";
    return `<div class="cm"><div class="by">${esc(c.name || "Reader")} &middot; ${day(c.created_at)} &nbsp;${del} ${rep}</div><p dir="auto">${esc(c.body)}</p></div>`;
  }).join("");
  const form = user ? `<form class="cform" method="post" action="/a/${slug}/comment">
        <textarea name="body" rows="3" maxlength="2000" dir="auto" placeholder="Write a comment..." required></textarea>
        <button>Post comment</button></form>
       ${slow ? `<p class="dim">Slow down a little. Try again in a minute.</p>` : ""}` : `<p class="dim" style="margin:12px 0"><a href="/login">Sign in</a> to comment.</p>`;
  return `<section id="comments" style="margin-top:48px"><h2>Comments (${list.length})</h2>${reported ? `<p class="dim" style="margin:8px 0">Thanks, our editors will take a look.</p>` : ""}${form}${items}</section>`;
}
__name(commentsView, "commentsView");
var shareRow = /* @__PURE__ */ __name((title, link) => {
  const both = encodeURIComponent(`${title} ${link}`);
  return `<style>.share{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 24px}
.share a{padding:5px 12px;border-radius:999px;border:1px solid #33333f;font-size:.82rem;text-decoration:none;color:#d1d5db}
.share a.wa{background:#128c4a;border-color:#128c4a;color:#fff}</style>
<div class="share">
  <a class="wa" href="https://wa.me/?text=${both}" target="_blank" rel="noopener">Share on WhatsApp</a>
  <a href="https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&amp;url=${encodeURIComponent(link)}" target="_blank" rel="noopener">X</a>
  <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}" target="_blank" rel="noopener">Facebook</a></div>`;
}, "shareRow");
var MSG = {
  sent: "Message sent.",
  short: "Please write a little more (at least 10 characters).",
  slow: "You've sent a few messages already. Try again later.",
  fail: "Couldn't send right now. Please try again later.",
  self: "That's your own profile."
};
function contactBox(p, user, m) {
  if (!p.contact_enabled || user && user.email === p.email) return "";
  const note = MSG[m] ? `<p class="dim" style="margin:8px 0">${MSG[m]}</p>` : "";
  const first = esc(String(p.name || "").split(" ")[0] || "this author");
  const body = user ? `<form class="cform" method="post" action="/by/${esc(p.handle)}/contact">
        <textarea name="message" rows="4" minlength="10" maxlength="3000" dir="auto" placeholder="Your message" required></textarea>
        <p class="dim" style="font-size:.8rem;margin:0 0 8px">Your name and email are shared so ${first} can reply.</p>
        <button>Send message</button></form>` : `<p class="dim" style="margin:8px 0"><a href="/login">Sign in</a> to send a message.</p>`;
  return `<section id="contact" style="margin-top:24px"><h2 style="font-size:1.2rem">Contact ${first}</h2>${note}${body}</section>`;
}
__name(contactBox, "contactBox");
async function newsRoute(url, env, user, links) {
  const PAGE2 = 20;
  if (url.pathname === "/") {
    const page = pageNum(url);
    const [hr, lr, cr] = await env.DB.batch([
      env.DB.prepare(
        `SELECT ${SEL} ${FROM} WHERE a.status = 'published' AND a.featured = 1
         ORDER BY a.published_at DESC LIMIT 1`
      ),
      env.DB.prepare(
        `SELECT ${SEL} ${FROM} WHERE a.status = 'published' AND a.featured = 0
           ORDER BY a.published_at DESC LIMIT ? OFFSET ?`
      ).bind(PAGE2 + 1, page * PAGE2),
      catsQ(env)
    ]);
    const hero = page === 0 ? hr.results[0] : null;
    const items = lr.results.slice(0, PAGE2);
    const body = hero || items.length ? (hero ? heroCard(hero) : "") + items.map((r) => card(r)).join("") : `<div class="soon"><h2>Something new is coming soon.</h2></div>`;
    const head = meta("og:type", "website") + meta("og:site_name", "ARY News") + meta("og:title", "ARY News") + meta("og:url", links.news);
    return html(frame("ARY News", bar(cr.results, "") + body + pager(page, lr.results.length > PAGE2, plainHref), head));
  }
  const sm = url.pathname.match(/^\/section\/([a-z0-9-]{1,60})$/);
  if (sm) {
    const page = pageNum(url);
    const [lr, cr] = await env.DB.batch([
      env.DB.prepare(
        `SELECT ${SEL} ${FROM} WHERE a.status = 'published' AND c.slug = ?
           ORDER BY a.published_at DESC LIMIT ? OFFSET ?`
      ).bind(sm[1], PAGE2 + 1, page * PAGE2),
      catsQ(env)
    ]);
    const cat = cr.results.find((c) => c.slug === sm[1]);
    if (!cat) return notFound();
    const items = lr.results.slice(0, PAGE2);
    const body = items.length ? items.map((r) => card(r)).join("") : `<p class="dim" style="margin-top:12px">No stories in this section yet.</p>`;
    const head = meta("og:type", "website") + meta("og:site_name", "ARY News") + meta("og:title", `${cat.name} | ARY News`);
    return html(
      frame(
        `${cat.name} | ARY News`,
        bar(cr.results, cat.slug) + `<h2 dir="auto" style="margin:4px 0 0">${esc(cat.name)}</h2>` + body + pager(page, lr.results.length > PAGE2, plainHref),
        head
      )
    );
  }
  if (url.pathname === "/search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const page = pageNum(url);
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const [cr, sr] = await env.DB.batch([
      catsQ(env),
      q.length >= 2 ? env.DB.prepare(
        `SELECT ${SEL} ${FROM} WHERE a.status = 'published'
               AND (a.title LIKE ? ESCAPE '\\' OR a.summary LIKE ? ESCAPE '\\' OR a.body LIKE ? ESCAPE '\\')
               ORDER BY (a.title LIKE ? ESCAPE '\\') DESC, a.published_at DESC LIMIT ? OFFSET ?`
      ).bind(like, like, like, like, PAGE2 + 1, page * PAGE2) : env.DB.prepare("SELECT 1 WHERE 0")
    ]);
    const items = sr.results.slice(0, PAGE2);
    const heading = q.length >= 2 ? `Results for &ldquo;${esc(q)}&rdquo;` : "Search";
    const body = q.length < 2 ? `<p class="dim" style="margin-top:12px">Type at least 2 characters.</p>` : items.length ? items.map((r) => card(r)).join("") : `<p class="dim" style="margin-top:12px">No stories found.</p>`;
    const href = /* @__PURE__ */ __name((n) => "?" + new URLSearchParams({ q, ...n ? { page: String(n) } : {} }), "href");
    return html(
      frame(
        "Search | ARY News",
        bar(cr.results, null, q) + `<h2 dir="auto" style="margin:4px 0 0">${heading}</h2>` + body + pager(page, sr.results.length > PAGE2, href),
        `<meta name="robots" content="noindex">`
      )
    );
  }
  const am = url.pathname.match(/^\/by\/([a-z0-9_]{3,30})$/);
  if (am) {
    const p = await env.DB.prepare(
      `SELECT u.email, u.handle, u.role, u.bio, u.avatar, u.contact_enabled, ${DN} AS name
         FROM users u WHERE u.handle = ? AND u.status = 'active' AND u.role != 'viewer'`
    ).bind(am[1]).first();
    if (!p) return notFound();
    const { results } = await env.DB.prepare(
      `SELECT ${SEL} ${FROM} WHERE a.author_email = ? AND a.status = 'published'
         ORDER BY a.published_at DESC LIMIT 50`
    ).bind(p.email).all();
    const head = meta("og:type", "profile") + meta("og:site_name", "ARY News") + meta("og:title", `${p.name} | ARY News`) + (p.bio ? meta("og:description", p.bio.slice(0, 200)) : "") + (p.avatar ? meta("og:image", `${links.news}/m/${p.avatar}`) : "");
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
    const [ar, cm, cr] = await env.DB.batch([
      env.DB.prepare(
        `SELECT a.title, a.summary, a.body, a.cover, a.published_at,
                  ${DN} AS author_name, u.handle AS author_handle,
                  COALESCE(NULLIF(e.display_name,''), e.name) AS editor_name, e.handle AS editor_handle,
                  c.name AS cat_name, c.slug AS cat_slug
           FROM articles a
           LEFT JOIN users u ON u.email = a.author_email
           LEFT JOIN users e ON e.email = a.edited_by
           LEFT JOIN categories c ON c.id = a.category_id
           WHERE a.slug = ? AND a.status = 'published'`
      ).bind(slug),
      env.DB.prepare(
        `SELECT c.id, c.body, c.created_at, c.author_email, ${DN} AS name
           FROM comments c JOIN articles a ON a.id = c.article_id
           LEFT JOIN users u ON u.email = c.author_email
           WHERE a.slug = ? AND a.status = 'published' ORDER BY c.created_at, c.id LIMIT 200`
      ).bind(slug),
      catsQ(env)
    ]);
    const a = ar.results[0];
    if (!a) return notFound();
    const words = a.body.trim().split(/\s+/).filter(Boolean).length;
    const desc = a.summary || "ARY News";
    const img = a.cover ? `${links.news}/m/${a.cover}` : "";
    const head = `<meta name="description" content="${esc(desc)}">` + meta("og:type", "article") + meta("og:site_name", "ARY News") + meta("og:title", a.title) + meta("og:description", desc) + meta("og:url", `${links.news}/a/${slug}`) + (img ? meta("og:image", img) : "") + `<meta name="twitter:card" content="${img ? "summary_large_image" : "summary"}">`;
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
}
__name(newsRoute, "newsRoute");

// src/content.js
var LABEL = { draft: "Draft", in_review: "In review", published: "Published" };
var STATUSES = Object.keys(LABEL);
var canCreate = /* @__PURE__ */ __name((u) => !!u && u.role === "journalist", "canCreate");
var ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
var randomCode = /* @__PURE__ */ __name((n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALPHA[b % ALPHA.length]).join(""), "randomCode");
var makeSlug = /* @__PURE__ */ __name(() => randomCode(8), "makeSlug");
var isEditor = /* @__PURE__ */ __name((u) => atLeast(u, "editor"), "isEditor");
var own = /* @__PURE__ */ __name((u, a) => a.author_email === u.email, "own");
var canView = /* @__PURE__ */ __name((u, a) => isEditor(u) || own(u, a), "canView");
var canEdit = /* @__PURE__ */ __name((u, a) => isEditor(u) || own(u, a) && a.status === "draft", "canEdit");
var canDelete = /* @__PURE__ */ __name((u, a) => isEditor(u) || own(u, a) && a.status === "draft", "canDelete");
function actionsFor(u, a) {
  const ed = isEditor(u);
  const mine = own(u, a);
  const out = [];
  if (a.status === "draft" && (mine || ed)) out.push(["submit", "Submit for review"]);
  if (a.status === "in_review" && (mine || ed)) out.push(["to_draft", ed && !mine ? "Send back to draft" : "Withdraw"]);
  if (ed && a.status !== "published") out.push(["publish", "Publish"]);
  if (ed && a.status === "published") out.push(["to_draft", "Unpublish"]);
  return out;
}
__name(actionsFor, "actionsFor");

// src/media.js
var TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
var MAX = 5 * 1024 * 1024;
var j = /* @__PURE__ */ __name((obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store" }
}), "j");
function sniff(b) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpg";
  if (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) return "png";
  if (b[0] === 82 && b[1] === 73 && b[2] === 70 && b[3] === 70 && b[8] === 87 && b[9] === 69 && b[10] === 66 && b[11] === 80) return "webp";
  return null;
}
__name(sniff, "sniff");
async function serveMedia(path, env) {
  const m = path.match(/^\/m\/([a-f0-9]{24})\.(jpg|png|webp)$/);
  if (!m) return notFound();
  const obj = await env.MEDIA.get(`${m[1]}.${m[2]}`);
  if (!obj) return notFound();
  return new Response(obj.body, {
    headers: {
      "content-type": TYPES[m[2]],
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff"
    }
  });
}
__name(serveMedia, "serveMedia");
async function upload(request, url, env) {
  if (!sameOrigin(request, url)) return notFound();
  let file;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return j({ error: "Bad upload" }, 400);
  }
  if (!file || typeof file === "string") return j({ error: "No file" }, 400);
  if (file.size > MAX) return j({ error: "Max 5 MB" }, 413);
  const buf = await file.arrayBuffer();
  const ext = sniff(new Uint8Array(buf.slice(0, 12)));
  if (!ext) return j({ error: "Use JPG, PNG or WebP" }, 415);
  const key = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("") + "." + ext;
  await env.MEDIA.put(key, buf, { httpMetadata: { contentType: TYPES[ext] } });
  return j({ ok: true, key, url: `/m/${key}` });
}
__name(upload, "upload");
var STUDIO_JS = String.raw`
(function () {
  if (window.__studio) return;
  window.__studio = 1;

  function toast(msg, ok) {
    var t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.className = (ok ? "ok" : "bad") + " show";
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  async function up(file) {
    var fd = new FormData();
    fd.append("file", file);
    var r = await fetch("/upload", { method: "POST", body: fd, credentials: "same-origin" });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok || !j.ok) throw new Error(j.error || "Upload failed");
    return j;
  }

  document.addEventListener("change", async function (e) {
    var t = e.target;
    if (!t.matches || !(t.matches("[data-cover]") || t.matches("[data-insert]"))) return;
    var file = t.files && t.files[0];
    if (!file) return;
    var isCover = t.hasAttribute("data-cover");
    var form = t.form;
    t.value = "";
    try {
      toast("Uploading...", true);
      var j = await up(file);
      if (isCover) {
        form.elements.cover.value = j.key;
        var p = document.getElementById("coverPrev");
        p.src = j.url;
        p.style.display = "block";
        toast("Cover set. Remember to Save.", true);
      } else {
        var ta = document.getElementById("body");
        var cap = (window.prompt("Caption (optional)", "") || "").replace(/[\[\]\r\n]+/g, " ").trim();
        var md = "\n\n![" + cap + "](" + j.url + ")\n\n";
        var s = ta.selectionStart || 0, en = ta.selectionEnd || 0;
        ta.value = ta.value.slice(0, s) + md + ta.value.slice(en);
        ta.selectionStart = ta.selectionEnd = s + md.length;
        ta.focus();
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        toast("Image inserted", true);
      }
    } catch (err) {
      toast(err.message, false);
    }
  });

  var tm;
  async function render() {
    var ta = document.getElementById("body");
    var pv = document.getElementById("preview");
    if (!ta || !pv || pv.style.display === "none") return;
    var fd = new FormData();
    fd.append("body", ta.value);
    var r = await fetch("/preview", { method: "POST", body: fd, credentials: "same-origin" });
    if (r.ok) pv.firstElementChild.innerHTML = await r.text();
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-preview],[data-cover-clear]");
    if (!b) return;
    if (b.hasAttribute("data-cover-clear")) {
      b.form.elements.cover.value = "";
      var p = document.getElementById("coverPrev");
      p.style.display = "none";
      p.removeAttribute("src");
      return;
    }
    var pv = document.getElementById("preview");
    var show = pv.style.display === "none";
    pv.style.display = show ? "block" : "none";
    b.textContent = show ? "Hide preview" : "Preview";
    render();
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "body") { clearTimeout(tm); tm = setTimeout(render, 500); }
  });
})();
`;

// src/reports.js
var fmt = /* @__PURE__ */ __name((t) => new Date(t * 1e3).toISOString().slice(0, 16).replace("T", " ") + " UTC", "fmt");
async function reportsPage(env, newsUrl) {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.body, c.created_at,
              COALESCE(NULLIF(u.display_name,''), NULLIF(u.name,''), 'Reader') AS author,
              a.title, a.slug, COUNT(r.id) AS n, MAX(r.created_at) AS last_at
       FROM comment_reports r
       JOIN comments c ON c.id = r.comment_id
       JOIN articles a ON a.id = c.article_id
       LEFT JOIN users u ON u.email = c.author_email
       WHERE r.status = 'open'
       GROUP BY c.id ORDER BY n DESC, last_at DESC LIMIT 100`
  ).all();
  const rows = results.map(
    (r) => `<tr>
      <td dir="auto" style="white-space:normal;min-width:260px;line-height:1.5">${esc(r.body.slice(0, 400))}</td>
      <td>${esc(r.author)}<div class="dim">${fmt(r.created_at)}</div></td>
      <td>${r.n}</td>
      <td dir="auto" style="white-space:normal"><a href="${esc(newsUrl)}/a/${esc(r.slug)}#comments">${esc(r.title)}</a></td>
      <td><form method="post" action="/reports/delete" class="inl"><input type="hidden" name="id" value="${r.id}"><button class="danger">Delete comment</button></form>
          <form method="post" action="/reports/dismiss" class="inl"><input type="hidden" name="id" value="${r.id}"><button>Dismiss</button></form></td></tr>`
  ).join("");
  return html(
    doc("Reports", `<div class="wrap">
<div class="top"><h2>Reported comments</h2><div class="dim"><a href="/">&larr; All stories</a></div></div>
<div class="tablewrap"><table><tr><th>Comment</th><th>Author</th><th>Reports</th><th>Story</th><th></th></tr>
${rows || `<tr><td colspan="5" class="dim">Nothing reported. All clear.</td></tr>`}</table></div>
<p class="dim" style="margin-top:12px;font-size:.85rem">Dismiss keeps the comment and clears its reports. Delete removes it for good.</p></div>`)
  );
}
__name(reportsPage, "reportsPage");
async function reportsAction(request, url, env) {
  if (!sameOrigin(request, url)) return notFound();
  const id = parseInt(String((await request.formData()).get("id") || ""), 10) || 0;
  if (id) {
    if (url.pathname === "/reports/delete") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM comment_reports WHERE comment_id = ?").bind(id),
        env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(id)
      ]);
    } else if (url.pathname === "/reports/dismiss") {
      await env.DB.prepare("UPDATE comment_reports SET status = 'dismissed' WHERE comment_id = ? AND status = 'open'").bind(id).run();
    }
  }
  return redirect("/reports");
}
__name(reportsAction, "reportsAction");

// src/studio.js
var COVER = /^[a-f0-9]{24}\.(jpg|png|webp)$/;
var X2 = `<style>${ARTCSS}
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
var fmt2 = /* @__PURE__ */ __name((t) => t ? new Date(t * 1e3).toISOString().slice(0, 16).replace("T", " ") : "", "fmt");
var fmtSecs = /* @__PURE__ */ __name((s) => {
  if (!s) return "\u2014";
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}, "fmtSecs");
var getCats = /* @__PURE__ */ __name(async (env) => (await env.DB.prepare("SELECT id, name FROM categories ORDER BY position, name").all()).results, "getCats");
var fields = /* @__PURE__ */ __name((form) => {
  const c = String(form.get("cover") || "");
  return {
    title: String(form.get("title") || "").trim().slice(0, 200) || "Untitled",
    summary: String(form.get("summary") || "").trim().slice(0, 400),
    body: String(form.get("body") || "").slice(0, 5e4),
    cover: COVER.test(c) ? c : "",
    cat: parseInt(String(form.get("category") || ""), 10) || 0
  };
}, "fields");
function listView(me, rows, status, openReports) {
  const ed = isEditor(me);
  const chip = /* @__PURE__ */ __name((label, v) => `<a class="chip${status === v ? " on" : ""}" href="${v ? `?status=${v}` : "?"}">${label}</a>`, "chip");
  const trs = rows.map((r) => {
    const pub = r.status === "published";
    return `<tr><td><a class="row" dir="auto" href="/edit/${r.id}">${esc(r.title)}</a></td>
      ${ed ? `<td class="dim">${esc(r.author_name || r.author_email)}</td>` : ""}
      <td><span class="badge s-${r.status}">${LABEL[r.status]}</span>${r.status === "draft" && r.review_note ? ` <span class="badge s-in_review">Changes requested</span>` : ""}</td>
      <td class="dim">${pub ? r.views : "\u2014"}</td><td class="dim">${pub ? fmtSecs(r.avg_secs) : "\u2014"}</td>
      <td class="dim">${fmt2(r.updated_at)} UTC</td></tr>`;
  }).join("");
  return doc("Studio", `${X2}<div class="wrap">
<div class="top"><h2>Studio &middot; ${ed ? "All stories" : "My drafts"}</h2>
 <div class="actions" style="margin:0"><a href="/profile"><button type="button">My profile</button></a>
 ${ed ? `<a href="/reports"><button type="button">Reports${openReports ? ` (${openReports})` : ""}</button></a>` : ""}
 ${canCreate(me) ? `<a href="/new"><button type="button">+ New draft</button></a>` : ""}</div></div>
${ed ? `<div class="chips">${chip("All", "")}${STATUSES.map((s) => chip(LABEL[s], s)).join("")}</div>` : ""}
<div class="tablewrap"><table><tr><th>Title</th>${ed ? "<th>Author</th>" : ""}<th>Status</th><th>Views</th><th>Avg read</th><th>Updated</th></tr>
${trs || `<tr><td colspan="6" class="dim">Nothing here yet.</td></tr>`}</table></div></div>`);
}
__name(listView, "listView");
function editorView(me, a, newsUrl, slinks = [], cats = []) {
  const isNew = !a;
  const editable = isNew || canEdit(me, a);
  const acts = isNew ? [] : actionsFor(me, a);
  const v = a || { title: "", summary: "", body: "", cover: "", category_id: null };
  const sectionField = `<div class="field"><label>Section</label><select name="category">
    <option value="0">No section</option>${cats.map((c) => `<option value="${c.id}"${v.category_id === c.id ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>`;
  const featuredField = isEditor(me) && a && a.status === "published" ? `<div class="field"><label class="chk"><input type="checkbox" name="featured"${a.featured ? " checked" : ""}> Feature this story at the top of the home page (replaces the current one)</label></div>` : "";
  const banner = a && a.status === "draft" && a.review_note ? `<div class="note"><strong>${esc(a.review_by || "An editor")} sent this back:</strong><br>${esc(a.review_note)}</div>` : "";
  const noteField = a && a.status === "in_review" && isEditor(me) && me.email !== a.author_email ? `<div class="field" style="margin-top:18px"><label>Note for the journalist (sent along if you send it back to draft)</label>
         <textarea dir="auto" name="note" rows="3" maxlength="1000" placeholder="What needs fixing?"></textarea></div>` : "";
  const content = editable ? `<div class="field"><label>Cover image (JPG, PNG or WebP, max 5 MB)</label>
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
         <div id="preview" class="art" style="display:none"><div class="text"></div></div></div>` : `<div class="art">${v.cover ? `<img class="cprev" src="/m/${esc(v.cover)}" alt="">` : ""}
       <h2 dir="auto">${esc(v.title)}</h2><p class="dim ro" dir="auto" style="margin:12px 0">${esc(v.summary)}</p>
       <div class="text">${renderBody(v.body)}</div></div>
       <p class="dim" style="margin-top:16px">This story is locked for you in its current status.</p>`;
  const buttons = (editable ? `<button name="do" value="save">Save</button>` : "") + acts.map(([k, l]) => `<button name="do" value="${k}">${esc(l)}</button>`).join("") + (!isNew && canDelete(me, a) ? `<button class="danger" name="do" value="delete">Delete</button>` : "");
  const share = a && a.status === "published" ? `<div class="field" style="margin-top:36px"><label>Tracked share links (each click is counted per device)</label>
         ${slinks.map(
    (l) => `<div class="sl"><span>${esc(l.label || "Untitled link")}</span>
             <input readonly value="${esc(newsUrl)}/s/${esc(l.code)}">
             <span class="dim">${l.clicks} clicks &middot; ${l.devices} devices</span></div>`
  ).join("")}
         <form method="post" action="/links/new" class="sl"><input type="hidden" name="article" value="${a.id}">
           <input name="label" maxlength="60" placeholder="Label, e.g. WhatsApp group">
           <button>Create link</button></form></div>` : "";
  return doc("Studio", `${X2}<div class="wrap" style="max-width:820px">
<div class="top"><h2>${isNew ? "New draft" : "Edit"} ${a ? `<span class="badge s-${a.status}">${LABEL[a.status]}</span>` : ""}</h2>
 <div class="dim"><a href="/">&larr; All stories</a>${a && a.status === "published" ? ` &nbsp; <a href="${newsUrl}/a/${esc(a.slug)}">View live</a>` : ""}</div></div>
${banner}
<form method="post" action="${isNew ? "/new" : `/edit/${a.id}`}">${content}${noteField}<div class="actions">${buttons}</div></form>${share}</div>`);
}
__name(editorView, "editorView");
function profileView(p, m, newsUrl) {
  const msg = {
    saved: ["Saved.", true],
    bad: ["Handle must be 3-30 letters, numbers or underscores.", false],
    taken: ["That handle is already taken.", false]
  }[m];
  const guess = (p.handle || p.name || "").toLowerCase().replace(/[^a-z0-9_]+/g, "").slice(0, 30);
  return doc("Profile", `${X2}<div class="wrap" style="max-width:640px">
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
__name(profileView, "profileView");
async function studioRoute(request, url, env, me, newsUrl) {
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
    const body = String((await request.formData()).get("body") || "").slice(0, 5e4);
    return new Response(renderBody(body), {
      headers: { "content-type": "text/html;charset=UTF-8", "cache-control": "no-store" }
    });
  }
  if (path === "/profile") {
    if (method === "GET") {
      const p = await env.DB.prepare("SELECT display_name, name, handle, bio, avatar, contact_enabled FROM users WHERE email = ?").bind(me.email).first();
      return html(profileView(p, url.searchParams.get("m"), newsUrl));
    }
    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const f = await request.formData();
      const handle = String(f.get("handle") || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,30}$/.test(handle)) return redirect("/profile?m=bad");
      const av = String(f.get("cover") || "");
      try {
        await env.DB.prepare("UPDATE users SET display_name=?, handle=?, bio=?, avatar=?, contact_enabled=? WHERE email=?").bind(
          String(f.get("display_name") || "").trim().slice(0, 60),
          handle,
          String(f.get("bio") || "").trim().slice(0, 500),
          COVER.test(av) ? av : "",
          f.get("contact") ? 1 : 0,
          me.email
        ).run();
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
    await env.DB.prepare("INSERT INTO links (code, article_id, label, created_by) VALUES (?,?,?,?)").bind(randomCode(7), a.id, String(f.get("label") || "").trim().slice(0, 60), me.email).run();
    return redirect(`/edit/${a.id}`);
  }
  if (path === "/" && method === "GET") {
    const sp = url.searchParams.get("status");
    const status = isEditor(me) && STATUSES.includes(sp) ? sp : "";
    const where = [];
    const args = [];
    if (!isEditor(me)) {
      where.push("a.author_email = ?");
      args.push(me.email);
    }
    if (status) {
      where.push("a.status = ?");
      args.push(status);
    }
    const { results } = await env.DB.prepare(
      `SELECT a.id, a.title, a.status, a.updated_at, a.author_email, a.review_note,
                COALESCE(NULLIF(u.display_name,''), u.name) AS author_name,
                (SELECT COUNT(*) FROM view_events v WHERE v.article_id = a.id) AS views,
                (SELECT AVG(v.secs) FROM view_events v WHERE v.article_id = a.id AND v.secs >= 5) AS avg_secs
         FROM articles a LEFT JOIN users u ON u.email = a.author_email
         ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY a.updated_at DESC LIMIT 100`
    ).bind(...args).all();
    let openReports = 0;
    if (isEditor(me)) {
      openReports = (await env.DB.prepare(
        `SELECT COUNT(DISTINCT r.comment_id) AS n FROM comment_reports r
             JOIN comments c ON c.id = r.comment_id WHERE r.status = 'open'`
      ).first()).n;
    }
    return html(listView(me, results, status, openReports));
  }
  if (path === "/new") {
    if (!canCreate(me)) return notFound();
    if (method === "GET") return html(editorView(me, null, newsUrl, [], await getCats(env)));
    if (method === "POST") {
      if (!sameOrigin(request, url)) return notFound();
      const f = fields(await request.formData());
      const r = await env.DB.prepare(
        `INSERT INTO articles (slug, title, summary, body, cover, category_id, author_email)
           VALUES (?,?,?,?,?,(SELECT id FROM categories WHERE id = ?),?)`
      ).bind(makeSlug(), f.title, f.summary, f.body, f.cover, f.cat, me.email).run();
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
        slinks = (await env.DB.prepare(
          `SELECT l.id, l.code, l.label, COUNT(c.id) AS clicks, COUNT(DISTINCT c.vid) AS devices
               FROM links l LEFT JOIN link_clicks c ON c.link_id = l.id
               WHERE l.article_id = ? GROUP BY l.id ORDER BY l.created_at DESC`
        ).bind(a.id).all()).results;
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
            env.DB.prepare("DELETE FROM articles WHERE id = ?").bind(a.id)
          ]);
        }
        return redirect("/");
      }
      if (form.has("title") && canEdit(me, a)) {
        const f = fields(form);
        const credit = isEditor(me) && me.email !== a.author_email ? 1 : 0;
        const stmts = [
          env.DB.prepare(
            `UPDATE articles SET title=?, summary=?, body=?, cover=?,
               category_id = (SELECT id FROM categories WHERE id = ?),
               edited_by = CASE WHEN ? = 1 THEN ? ELSE edited_by END,
               updated_at=strftime('%s','now') WHERE id=?`
          ).bind(f.title, f.summary, f.body, f.cover, f.cat, credit, me.email, a.id)
        ];
        if (isEditor(me) && a.status === "published") {
          const feat = form.get("featured") ? 1 : 0;
          if (feat) stmts.push(env.DB.prepare("UPDATE articles SET featured = 0 WHERE featured = 1 AND id != ?").bind(a.id));
          stmts.push(env.DB.prepare("UPDATE articles SET featured = ? WHERE id = ?").bind(feat, a.id));
        }
        await env.DB.batch(stmts);
      }
      if (act !== "save" && actionsFor(me, a).some(([k]) => k === act)) {
        const next = act === "submit" ? "in_review" : act === "publish" ? "published" : "draft";
        const note = String(form.get("note") || "").trim().slice(0, 1e3);
        const sendBack = act === "to_draft" && a.status === "in_review" && isEditor(me) && me.email !== a.author_email ? 1 : 0;
        await env.DB.prepare(
          `UPDATE articles SET status = ?, updated_at = strftime('%s','now'),
             published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, strftime('%s','now')) ELSE published_at END,
             published_by = CASE WHEN ? = 'published' THEN ? ELSE published_by END,
             review_note = CASE WHEN ? = 1 THEN ? WHEN ? IN ('in_review','published') THEN '' ELSE review_note END,
             review_by   = CASE WHEN ? = 1 THEN ? WHEN ? IN ('in_review','published') THEN NULL ELSE review_by END
             WHERE id = ? AND status = ?`
        ).bind(next, next, next, me.email, sendBack, note, next, sendBack, me.name || "An editor", next, a.id, a.status).run();
      }
      return redirect(`/edit/${a.id}`);
    }
  }
  return redirect("/");
}
__name(studioRoute, "studioRoute");

// src/theme.js
var THEME_CSS = `
.nav .theme{margin-left:8px}
.theme::before{content:"Light"}
html[data-theme="light"] .theme::before{content:"Dark"}

html[data-theme="light"]{color-scheme:light}
html[data-theme="light"] body{background:#f7f7f9;color:#111827}
html[data-theme="light"] a{color:#4b5563}
html[data-theme="light"] .dim,html[data-theme="light"] th,html[data-theme="light"] .meta,
html[data-theme="light"] .meta a,html[data-theme="light"] .credit,html[data-theme="light"] .credit a,
html[data-theme="light"] .soon,html[data-theme="light"] .cm .by,html[data-theme="light"] .hint,
html[data-theme="light"] .field label,html[data-theme="light"] .art figcaption,
html[data-theme="light"] .nav .me{color:#6b7280}
html[data-theme="light"] button,html[data-theme="light"] select,html[data-theme="light"] input,
html[data-theme="light"] .wrap textarea,html[data-theme="light"] .cform textarea{background:#fff;color:#111827;border-color:#d1d5db}
html[data-theme="light"] button.link{background:none;border:none;color:#4b5563}
html[data-theme="light"] button.danger{border-color:#fca5a5;color:#b91c1c}
html[data-theme="light"] button.dirty{background:#e11d2e;border-color:#e11d2e;color:#fff}
html[data-theme="light"] .field label.up{color:#111827}
html[data-theme="light"] .chip{border-color:#d1d5db;color:#374151}
html[data-theme="light"] .chip.on{background:#e11d2e;border-color:#e11d2e;color:#fff}
html[data-theme="light"] th,html[data-theme="light"] td,html[data-theme="light"] .story,
html[data-theme="light"] .cm{border-color:#e5e7eb}
html[data-theme="light"] #preview{border-color:#d1d5db}

html[data-theme="light"] .nav{background:rgba(247,247,249,.92);border-bottom-color:#e5e7eb}
html[data-theme="light"] .nav .logo{color:#111827}
html[data-theme="light"] .nav a.l{color:#4b5563}
html[data-theme="light"] .nav a.l:hover{color:#111827}
html[data-theme="light"] .nav a.l.on{background:#e5e7eb;color:#111827}
html[data-theme="light"] .tabs a{color:#4b5563}
html[data-theme="light"] .tabs a.on{background:#e5e7eb;color:#111827}

html[data-theme="light"] tr.flash-ok td{background:#dcfce7}
html[data-theme="light"] tr.flash-bad td{background:#fee2e2}

html[data-theme="light"] .r-admin,html[data-theme="light"] .s-blocked{color:#b91c1c;border-color:#fca5a5}
html[data-theme="light"] .r-manager{color:#c2410c;border-color:#fdba74}
html[data-theme="light"] .r-editor{color:#1d4ed8;border-color:#93c5fd}
html[data-theme="light"] .r-journalist,html[data-theme="light"] .s-active,
html[data-theme="light"] .s-published{color:#15803d;border-color:#86efac}
html[data-theme="light"] .r-viewer,html[data-theme="light"] .s-draft{color:#4b5563;border-color:#d1d5db}
html[data-theme="light"] .s-in_review{color:#b45309;border-color:#fcd34d}

html[data-theme="light"] .story h3 a,html[data-theme="light"] a.row{color:#111827}
html[data-theme="light"] .story p,html[data-theme="light"] .art .lede,html[data-theme="light"] .bio,
html[data-theme="light"] .art .text blockquote{color:#374151}
html[data-theme="light"] .art .text p{color:#1f2937}
html[data-theme="light"] .art .text a{color:#be123c}

html[data-theme="light"] .secbar a{border-color:#d1d5db;color:#374151}
html[data-theme="light"] .secbar a.on{background:#e11d2e;border-color:#e11d2e;color:#fff}
html[data-theme="light"] .hero{border-color:#e5e7eb}
html[data-theme="light"] .hero h2 a{color:#111827}
html[data-theme="light"] .hero p{color:#374151}

html[data-theme="light"] .note{background:#fffbeb;border-color:#fcd34d;color:#92400e}
html[data-theme="light"] .share a{border-color:#d1d5db;color:#374151}
html[data-theme="light"] .share a.wa{background:#128c4a;border-color:#128c4a;color:#fff}

`;
async function applyTheme(res, request, env) {
  if (new URL(request.url).hostname === `home.${env.BASE_DOMAIN}`) return res;
  if (getCookie(request, "theme") !== "light") return res;
  if (!(res.headers.get("content-type") || "").includes("text/html")) return res;
  const body = (await res.text()).replace('<html lang="en">', '<html lang="en" data-theme="light">');
  return new Response(body, res);
}
__name(applyTheme, "applyTheme");

// src/chrome.js
var CSS2 = `
.nav{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:6px;padding:10px 20px;background:rgba(11,11,15,.9);backdrop-filter:blur(8px);border-bottom:1px solid #20202a}
.nav .logo{font-weight:700;font-size:1.15rem;color:#fff;text-decoration:none;margin-right:14px;letter-spacing:-.02em}
.nav a.l{padding:6px 12px;border-radius:8px;color:#9ca3af;text-decoration:none;font-size:.9rem}
.nav a.l:hover{color:#fff}
.nav a.l.on{background:#1f1f29;color:#fff}
.nav .sp{flex:1}
.nav .me{font-size:.82rem;color:#9ca3af;margin-right:8px}
.nav form{display:inline}
@media(max-width:640px){.nav .me{display:none}}
td{transition:background .8s}
tr.flash-ok td{background:#10301d}
tr.flash-bad td{background:#3a1212}
button.dirty{background:#e11d2e;border-color:#e11d2e}
#toast{position:fixed;bottom:20px;left:50%;transform:translate(-50%,20px);opacity:0;transition:.25s;padding:10px 18px;border-radius:8px;font-size:.9rem;z-index:99;pointer-events:none}
#toast.show{opacity:1;transform:translate(-50%,0)}
#toast.ok{background:#14532d;color:#d1fae5}
#toast.bad{background:#7f1d1d;color:#fee2e2}
`;
function navHtml(user, links, section) {
  const l = /* @__PURE__ */ __name((key, href, label) => `<a class="l${section === key ? " on" : ""}" href="${href}">${label}</a>`, "l");
  const items = [l("news", links.news, "News")];
  if (atLeast(user, "journalist")) items.push(l("studio", links.studio, "Studio"));
  if (atLeast(user, "manager")) items.push(l("console", links.console, "Console"));
  const right = user ? `<span class="me">${esc(user.email)} &middot; ${esc(user.role)}</span>
       <form method="post" action="/logout"><button class="link">Sign out</button></form>` : `<a class="l" href="/login">Sign in</a>`;
  const extra = section === "studio" ? `<script src="/_/studio.js" defer><\/script>` : "";
  return `<style>${CSS2}${THEME_CSS}</style><nav class="nav"><a class="logo" href="${links.news}">ARY <span class="accent">News</span></a>${items.join("")}<span class="sp"></span><button type="button" class="theme" data-theme-toggle aria-label="Switch light or dark mode"></button>${right}</nav><script src="/_/app.js" defer><\/script>${extra}`;
}
__name(navHtml, "navHtml");
async function chrome(res, user, links, section) {
  if (res.status !== 200 || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  const nav = navHtml(user, links, section);
  const body = (await res.text()).replace("<body>", () => "<body>" + nav);
  return new Response(body, res);
}
__name(chrome, "chrome");
var APP_JS = `
(function () {
  if (window.__ary) return;
  window.__ary = 1;
  var pre = new Map();
  var TTL = 10000;
  var SKIP = ["/login", "/logout", "/auth", "/_"];

  function toast(msg, ok) {
    var t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.className = (ok ? "ok" : "bad") + " show";
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  async function load(u) {
    var r = await fetch(u, { credentials: "same-origin" });
    var type = r.headers.get("content-type") || "";
    if (type.indexOf("text/html") < 0 || new URL(r.url).origin !== location.origin) throw new Error("x");
    return { url: r.url, text: await r.text() };
  }

  function swap(page, push) {
    var d = new DOMParser().parseFromString(page.text, "text/html");
    d.querySelectorAll("script").forEach(function (s) { s.remove(); });
    document.title = d.title;
    document.head.querySelectorAll("style").forEach(function (s) { s.remove(); });
    d.head.querySelectorAll("style").forEach(function (s) { document.head.appendChild(s); });
    document.body.replaceWith(d.body);
    if (push) history.pushState(null, "", page.url);
    window.scrollTo(0, 0);
    track();
  }

  async function go(u, push) {
    try {
      var hit = pre.get(u);
      var p = hit && Date.now() - hit.t < TTL ? hit.p : load(u);
      pre.delete(u);
      swap(await p, push);
    } catch (e) {
      location.assign(u);
    }
  }

  function local(a) {
    if (!a || a.origin !== location.origin || a.target || a.hasAttribute("download")) return false;
    return !SKIP.some(function (p) { return a.pathname.indexOf(p) === 0; });
  }

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a");
    if (!local(a)) return;
    e.preventDefault();
    go(a.href, true);
  });

  document.addEventListener("pointerover", function (e) {
    var a = e.target.closest && e.target.closest("a");
    if (!local(a) || pre.has(a.href)) return;
    var p = load(a.href);
    p.catch(function () {});
    pre.set(a.href, { t: Date.now(), p: p });
  });

  window.addEventListener("popstate", function () { go(location.href, false); });

  document.addEventListener("change", function (e) {
    var s = e.target;
    if (!s.matches || !s.matches("form[data-kind=role] select")) return;
    var orig = Array.prototype.find.call(s.options, function (o) { return o.defaultSelected; });
    s.form.querySelector("button").classList.toggle("dirty", !orig || s.value !== orig.value);
  });

  document.addEventListener("submit", async function (e) {
    var f = e.target;
    pre.clear();

    if (!f.hasAttribute("data-ajax")) {
      if (f.method === "get" && new URL(f.action).origin === location.origin) {
        e.preventDefault();
        var u = new URL(f.action);
        var p = new URLSearchParams();
        new FormData(f).forEach(function (v, k) { if (v) p.append(k, v); });
        u.search = p.toString();
        go(u.href, true);
      }
      return;
    }

    e.preventDefault();
    var tr = f.closest("tr");
    var btn = f.querySelector("button");
    btn.disabled = true;
    try {
      var r = await fetch(f.action, {
        method: "POST",
        body: new FormData(f),
        headers: { accept: "application/json" },
        credentials: "same-origin"
      });
      var j = await r.json();
      toast(j.ok ? j.msg : "Not allowed", j.ok);
      if (tr) {
        if (j.ok) {
          ["role", "status"].forEach(function (k) {
            var b = tr.querySelector('[data-k="' + k + '"]');
            if (b) { b.textContent = j[k]; b.className = "badge " + (k === "role" ? "r" : "s") + "-" + j[k]; }
          });
          var blocked = j.status === "blocked";
          tr.classList.toggle("blocked", blocked);
          var sf = tr.querySelector("form[data-kind=status]");
          if (sf) {
            sf.querySelector("[name=status]").value = blocked ? "active" : "blocked";
            var sb = sf.querySelector("button");
            sb.textContent = blocked ? "Unblock" : "Block";
            sb.className = blocked ? "" : "danger";
          }
          var sel = tr.querySelector("form[data-kind=role] select");
          if (sel) {
            Array.prototype.forEach.call(sel.options, function (o) { o.defaultSelected = o.value === j.role; });
            sel.form.querySelector("button").classList.remove("dirty");
          }
        }
        var cls = j.ok ? "flash-ok" : "flash-bad";
        tr.classList.add(cls);
        setTimeout(function () { tr.classList.remove(cls); }, 1200);
      }
    } catch (err) {
      toast("Network error", false);
    }
    btn.disabled = false;
  });
    var cur = null, t0 = 0, acc = 0;

  function flush() {
    if (!cur) return;
    if (t0) {
      acc += (Date.now() - t0) / 1000;
      t0 = document.visibilityState === "visible" ? Date.now() : 0;
    }
    var s = Math.floor(acc);
    if (s < 1 || !cur.id) return;
    acc -= s;
    var fd = new FormData();
    fd.append("id", cur.id);
    fd.append("s", s);
    navigator.sendBeacon("/_/t", fd);
  }

  function track() {
    flush();
    cur = null; acc = 0; t0 = 0;
    var el = document.getElementById("ary-a");
    if (!el) return;
    var me = { id: 0 };
    cur = me;
    if (document.visibilityState === "visible") t0 = Date.now();
    var fd = new FormData();
    fd.append("a", el.getAttribute("data-a"));
    fetch("/_/v", { method: "POST", body: fd, credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { if (j && j.id) me.id = j.id; })
      .catch(function () {});
  }

  document.addEventListener("visibilitychange", function () {
    if (!cur) return;
    if (document.visibilityState === "hidden") flush(); else t0 = Date.now();
  });
  window.addEventListener("pagehide", flush);
  track();
    document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-theme-toggle]");
    if (!b) return;
    var root = document.documentElement;
    var light = root.getAttribute("data-theme") !== "light";
    if (light) root.setAttribute("data-theme", "light"); else root.removeAttribute("data-theme");
    var base = location.hostname.split(".").slice(-2).join(".");
    document.cookie = "theme=" + (light ? "light" : "dark") + "; Path=/; Domain=." + base +
      "; Max-Age=31536000; SameSite=Lax; Secure";
  });
})();
`;

// src/comments.js
async function commentRoute(request, url, env, user) {
  if (!sameOrigin(request, url)) return notFound();
  if (!user) return redirect("/login");
  const post = url.pathname.match(/^\/a\/([a-z0-9-]{1,80})\/comment$/);
  if (post) {
    const back = `/a/${post[1]}`;
    const body = String((await request.formData()).get("body") || "").trim().slice(0, 2e3);
    if (!body) return redirect(`${back}#comments`);
    const a = await env.DB.prepare("SELECT id FROM articles WHERE slug = ? AND status = 'published'").bind(post[1]).first();
    if (!a) return notFound();
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE author_email = ? AND created_at > strftime('%s','now') - 60").bind(user.email).first();
    if (recent.n >= 3) return redirect(`${back}?c=slow#comments`);
    await env.DB.prepare("INSERT INTO comments (article_id, author_email, body) VALUES (?,?,?)").bind(a.id, user.email, body).run();
    return redirect(`${back}#comments`);
  }
  const rep = url.pathname.match(/^\/c\/(\d+)\/report$/);
  if (rep) {
    const c = await env.DB.prepare("SELECT c.id, c.author_email, a.slug FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.id = ? AND a.status = 'published'").bind(Number(rep[1])).first();
    if (!c) return notFound();
    if (c.author_email !== user.email) {
      const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM comment_reports WHERE reporter_email = ? AND created_at > strftime('%s','now') - 3600").bind(user.email).first();
      if (recent.n < 10) {
        await env.DB.prepare("INSERT OR IGNORE INTO comment_reports (comment_id, reporter_email) VALUES (?, ?)").bind(c.id, user.email).run();
      }
    }
    return redirect(`/a/${c.slug}?r=1#comments`);
  }
  const del = url.pathname.match(/^\/c\/(\d+)\/delete$/);
  if (del) {
    const c = await env.DB.prepare("SELECT c.id, c.author_email, a.slug FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.id = ?").bind(Number(del[1])).first();
    if (!c) return notFound();
    if (c.author_email === user.email || atLeast(user, "editor")) {
      await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(c.id).run();
    }
    return redirect(`/a/${c.slug}#comments`);
  }
  return notFound();
}
__name(commentRoute, "commentRoute");

// src/track.js
var VID = /^[a-f0-9]{24}$/;
var BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|embed|curl|wget|python|headless|monitor|uptime|lighthouse/i;
var hex = /* @__PURE__ */ __name((n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join(""), "hex");
var isBot = /* @__PURE__ */ __name((ua) => !ua || BOT.test(ua), "isBot");
function parseUA(ua) {
  const device = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop";
  const browser = /FBAN|FBAV/.test(ua) ? "Facebook app" : /Instagram/.test(ua) ? "Instagram app" : /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Other";
  return { device, browser, os };
}
__name(parseUA, "parseUA");
function visitor(request) {
  const have = getCookie(request, "vid");
  if (have && VID.test(have)) return { vid: have, set: null };
  const vid = hex(12);
  return { vid, set: cookie("vid", vid, 60 * 60 * 24 * 365) };
}
__name(visitor, "visitor");
async function fingerprint(request) {
  const s = [request.headers.get("user-agent"), request.headers.get("accept-language"), request.cf?.country].join("|");
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(fingerprint, "fingerprint");
var okOrigin = /* @__PURE__ */ __name((request, url) => {
  const o = request.headers.get("origin");
  return !o || o === url.origin;
}, "okOrigin");
var json = /* @__PURE__ */ __name((obj, headers = {}) => new Response(JSON.stringify(obj), {
  headers: { "content-type": "application/json", "cache-control": "no-store", ...headers }
}), "json");
async function recordView(request, url, env) {
  if (!okOrigin(request, url)) return notFound();
  if (isBot(request.headers.get("user-agent") || "")) return json({});
  const slug = String((await request.formData()).get("a") || "");
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return json({});
  const a = await env.DB.prepare("SELECT id FROM articles WHERE slug = ? AND status = 'published'").bind(slug).first();
  if (!a) return json({});
  const v = visitor(request);
  const r = await env.DB.prepare("INSERT INTO view_events (article_id, vid) VALUES (?, ?)").bind(a.id, v.vid).run();
  return json({ id: r.meta.last_row_id }, v.set ? { "set-cookie": v.set } : {});
}
__name(recordView, "recordView");
async function recordTime(request, url, env) {
  if (!okOrigin(request, url)) return notFound();
  const f = await request.formData();
  const id = parseInt(String(f.get("id") || ""), 10);
  const s = Math.min(1800, Math.max(0, parseInt(String(f.get("s") || ""), 10) || 0));
  const vid = getCookie(request, "vid");
  if (id && s && vid && VID.test(vid)) {
    await env.DB.prepare("UPDATE view_events SET secs = MIN(secs + ?, 3600) WHERE id = ? AND vid = ?").bind(s, id, vid).run();
  }
  return new Response(null, { status: 204 });
}
__name(recordTime, "recordTime");
async function trackedLink(request, url, env, user, ctx) {
  const m = url.pathname.match(/^\/s\/([a-z0-9]{4,12})$/);
  if (!m) return notFound();
  const l = await env.DB.prepare("SELECT l.id, a.slug FROM links l JOIN articles a ON a.id = l.article_id WHERE l.code = ? AND a.status = 'published'").bind(m[1]).first();
  if (!l) return notFound();
  const headers = new Headers({ Location: `${url.origin}/a/${l.slug}`, "cache-control": "no-store" });
  const ua = request.headers.get("user-agent") || "";
  if (!isBot(ua)) {
    const v = visitor(request);
    if (v.set) headers.append("Set-Cookie", v.set);
    const p = parseUA(ua);
    let ref = "";
    try {
      ref = new URL(request.headers.get("referer") || "").hostname;
    } catch {
    }
    const fp = await fingerprint(request);
    ctx.waitUntil(
      env.DB.prepare(
        `INSERT INTO link_clicks (link_id, vid, fp, user_email, country, device, browser, os, referrer)
           VALUES (?,?,?,?,?,?,?,?,?)`
      ).bind(l.id, v.vid, fp, user ? user.email : null, request.cf?.country || "", p.device, p.browser, p.os, ref).run()
    );
  }
  return new Response(null, { status: 302, headers });
}
__name(trackedLink, "trackedLink");

// src/contact.js
async function contactRoute(request, url, env, user) {
  const m = url.pathname.match(/^\/by\/([a-z0-9_]{3,30})\/contact$/);
  if (!m) return notFound();
  if (!sameOrigin(request, url)) return notFound();
  if (!user) return redirect("/login");
  const back = /* @__PURE__ */ __name((code) => redirect(`/by/${m[1]}?m=${code}#contact`), "back");
  const t = await env.DB.prepare(
    `SELECT email, COALESCE(NULLIF(display_name,''), name) AS name FROM users
       WHERE handle = ? AND status = 'active' AND contact_enabled = 1 AND role != 'viewer'`
  ).bind(m[1]).first();
  if (!t) return notFound();
  if (t.email === user.email) return back("self");
  const msg = String((await request.formData()).get("message") || "").trim().slice(0, 3e3);
  if (msg.length < 10) return back("short");
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_log WHERE from_email = ? AND at > strftime('%s','now') - 3600").bind(user.email).first();
  if (recent.n >= 3) return back("slow");
  const sender = String(user.name || user.email).replace(/[\r\n]+/g, " ").slice(0, 80);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [t.email],
      reply_to: user.email,
      subject: `Message from ${sender} via ARY News`,
      text: `${sender} (${user.email}) wrote to you through your ARY News profile:

${msg}

--
Reply to this email to answer them directly.`
    })
  });
  if (!res.ok) {
    console.log("MAIL FAIL", res.status, await res.text());
    return back("fail");
  }
  await env.DB.prepare("INSERT INTO contact_log (from_email, to_email) VALUES (?, ?)").bind(user.email, t.email).run();
  return back("sent");
}
__name(contactRoute, "contactRoute");

// src/insights.js
var fmtSecs2 = /* @__PURE__ */ __name((s) => {
  if (!s) return "\u2014";
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}, "fmtSecs");
var fmtTime = /* @__PURE__ */ __name((t) => t ? new Date(t * 1e3).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never", "fmtTime");
async function statsPage(env) {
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
    )
  ]);
  const arows = authors.results.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.stories}</td><td>${r.views}</td><td>${fmtSecs2(r.eng_n ? r.eng / r.eng_n : 0)}</td></tr>`).join("");
  const trows = top.results.map((r) => `<tr><td dir="auto" style="white-space:normal">${esc(r.title)}</td><td>${r.views}</td><td>${r.readers}</td><td>${fmtSecs2(r.avg_secs)}</td></tr>`).join("");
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
__name(statsPage, "statsPage");
async function linksPage(env) {
  const { results } = await env.DB.prepare(
    `SELECT l.id, l.label, l.created_by, a.title,
              COUNT(c.id) AS clicks, COUNT(DISTINCT c.vid) AS devices, MAX(c.at) AS last_at
       FROM links l JOIN articles a ON a.id = l.article_id LEFT JOIN link_clicks c ON c.link_id = l.id
       GROUP BY l.id ORDER BY COALESCE(MAX(c.at), l.created_at) DESC LIMIT 200`
  ).all();
  const rows = results.map(
    (r) => `<tr><td><a href="/links/${r.id}">${esc(r.label || "Untitled link")}</a></td>
      <td dir="auto" style="white-space:normal">${esc(r.title)}</td><td>${r.clicks}</td><td>${r.devices}</td>
      <td class="dim">${fmtTime(r.last_at)}</td><td class="dim">${esc(r.created_by)}</td></tr>`
  ).join("");
  return html(
    doc("Console", `<div class="wrap">${consoleTabs("links")}<h2>Tracked share links</h2>
<div class="tablewrap"><table><tr><th>Label</th><th>Story</th><th>Clicks</th><th>Devices</th><th>Last click</th><th>Created by</th></tr>
${rows || `<tr><td colspan="6" class="dim">No links yet. Create them from a published story in the studio.</td></tr>`}</table></div></div>`)
  );
}
__name(linksPage, "linksPage");
async function linkPage(env, id) {
  const l = await env.DB.prepare("SELECT l.id, l.label, a.title FROM links l JOIN articles a ON a.id = l.article_id WHERE l.id = ?").bind(id).first();
  if (!l) return notFound();
  const { results } = await env.DB.prepare(
    `SELECT c.at, c.vid, c.country, c.device, c.browser, c.os, c.referrer, c.user_email,
              COALESCE(NULLIF(u.display_name,''), u.name) AS uname
       FROM link_clicks c LEFT JOIN users u ON u.email = c.user_email
       WHERE c.link_id = ? ORDER BY c.at DESC, c.id DESC LIMIT 300`
  ).bind(id).all();
  const per = {};
  for (const r of results) per[r.vid] = (per[r.vid] || 0) + 1;
  const rows = results.map(
    (r) => `<tr><td class="dim">${fmtTime(r.at)}</td><td><code>${esc(r.vid.slice(0, 6))}</code></td><td>${per[r.vid]}</td>
      <td>${r.user_email ? `${esc(r.uname || "")} <span class="dim">(${esc(r.user_email)})</span>` : `<span class="dim">anonymous</span>`}</td>
      <td>${esc(r.device)} &middot; ${esc(r.browser)} &middot; ${esc(r.os)}</td><td>${esc(r.country || "\u2014")}</td>
      <td class="dim">${esc(r.referrer || "direct")}</td></tr>`
  ).join("");
  return html(
    doc("Console", `<div class="wrap">${consoleTabs("links")}
<h2 dir="auto">${esc(l.label || "Untitled link")}</h2><p class="dim" dir="auto" style="margin:6px 0 16px">${esc(l.title)}</p>
<div class="tablewrap"><table><tr><th>Time</th><th>Device</th><th>Clicks from device</th><th>Who</th><th>Browser</th><th>Country</th><th>From</th></tr>
${rows || `<tr><td colspan="7" class="dim">No clicks yet.</td></tr>`}</table></div>
<p class="dim" style="margin-top:12px;font-size:.85rem">A device is a cookie ID. Clearing cookies or switching browsers looks like a new device, and WhatsApp's in-app browser keeps its own cookies. "Who" only appears if the clicker was signed in. Link-preview bots are not counted.</p></div>`)
  );
}
__name(linkPage, "linkPage");

// src/sections.js
var slugify = /* @__PURE__ */ __name((t) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40), "slugify");
async function sectionsPage(env) {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.name, c.slug, c.position, COUNT(a.id) AS n
       FROM categories c LEFT JOIN articles a ON a.category_id = c.id AND a.status = 'published'
       GROUP BY c.id ORDER BY c.position, c.name`
  ).all();
  const rows = results.map(
    (c) => `<tr>
      <td><form method="post" action="/sections/save" class="inl">
        <input type="hidden" name="id" value="${c.id}">
        <input name="name" value="${esc(c.name)}" maxlength="40" dir="auto" required>
        <input name="position" type="number" value="${c.position}" style="width:70px" title="Order">
        <button>Save</button></form></td>
      <td class="dim">/section/${esc(c.slug)}</td><td class="dim">${c.n}</td>
      <td><form method="post" action="/sections/delete" class="inl">
        <input type="hidden" name="id" value="${c.id}"><button class="danger">Delete</button></form></td></tr>`
  ).join("");
  return html(
    doc("Console", `<div class="wrap">${consoleTabs("sections")}<h2>Sections</h2>
<form class="search" method="post" action="/sections/add" style="margin:16px 0">
  <input name="name" placeholder="New section name" maxlength="40" dir="auto" required><button>Add</button></form>
<div class="tablewrap"><table><tr><th>Name and order</th><th>URL</th><th>Published</th><th></th></tr>
${rows || `<tr><td colspan="4" class="dim">No sections yet.</td></tr>`}</table></div>
<p class="dim" style="margin-top:12px;font-size:.85rem">Lower order numbers appear first. Deleting a section keeps its stories, they just lose the label.</p></div>`)
  );
}
__name(sectionsPage, "sectionsPage");
async function sectionsAction(request, url, env) {
  if (!sameOrigin(request, url)) return notFound();
  const f = await request.formData();
  const path = url.pathname;
  const name = String(f.get("name") || "").trim().slice(0, 40);
  const id = parseInt(String(f.get("id") || ""), 10) || 0;
  if (path === "/sections/add" && name) {
    const base = slugify(name) || randomCode(5);
    const pos = (await env.DB.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM categories").first()).p;
    for (const slug of [base, `${base}-${randomCode(3)}`]) {
      try {
        await env.DB.prepare("INSERT INTO categories (slug, name, position) VALUES (?,?,?)").bind(slug, name, pos).run();
        break;
      } catch {
      }
    }
  } else if (path === "/sections/save" && id && name) {
    const pos = parseInt(String(f.get("position") || "0"), 10) || 0;
    await env.DB.prepare("UPDATE categories SET name = ?, position = ? WHERE id = ?").bind(name, pos, id).run();
  } else if (path === "/sections/delete" && id) {
    await env.DB.batch([
      env.DB.prepare("UPDATE articles SET category_id = NULL WHERE category_id = ?").bind(id),
      env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(id)
    ]);
  }
  return redirect("/sections");
}
__name(sectionsAction, "sectionsAction");

// src/landing.js
var CSS3 = `
body{background:#fff;color:#111}
.lp{max-width:1040px;margin:0 auto;padding:0 20px;color:#111}
.lp header{display:flex;justify-content:space-between;align-items:center;padding:20px 0}
.lp .logo{font-weight:700;font-size:1.3rem;color:#111;text-decoration:none;letter-spacing:-.02em}
.lp header a.s{font-size:.9rem;color:#6b7280;text-decoration:none}
.lp section{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center;padding:56px 0}
.lp section.alt{border-top:1px solid #e5e7eb}
.lp h1{font-size:clamp(2rem,5vw,3.2rem);line-height:1.1;letter-spacing:-.02em;color:#111}
.lp h2{font-size:clamp(1.5rem,3.5vw,2.1rem);line-height:1.2;letter-spacing:-.01em;color:#111}
.lp p.lead{margin-top:16px;font-size:1.1rem;line-height:1.6;color:#4b5563}
.lp .cta{margin-top:28px}
.lp .btn{display:inline-block;padding:11px 22px;border-radius:8px;text-decoration:none;font-size:.95rem;background:#e11d2e;border:1px solid #e11d2e;color:#fff}
.lp video{width:100%;height:auto;display:block;mix-blend-mode:multiply}
.lp footer{padding:28px 0 40px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:.85rem}
@media(max-width:760px){.lp section{grid-template-columns:1fr;gap:24px;padding:36px 0}.lp section.alt .media{order:-1}}
`;
var landing = /* @__PURE__ */ __name((links) => html(
  doc(
    "ARY News",
    `<style>${CSS3}</style><div class="lp">
<header><a class="logo" href="/">ARY <span class="accent">News</span></a>
  <a class="s" href="${links.news}/login">Sign in</a></header>

<section>
  <div>
    <h1>The day's news, in one place.</h1>
    <p class="lead">Stories from our reporters, Independently published.</p>
    <div class="cta"><a class="btn" href="${links.news}">Read the news</a></div>
  </div>
  <div class="media"><video src="/robot-hands.mp4" autoplay muted loop playsinline preload="auto" aria-hidden="true"></video></div>
</section>

<section class="alt">
  <div class="media"><video src="/reading-news.mp4" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video></div>
  <div>
    <h2>Join the conversation.</h2>
    <p class="lead">Sign in to comment and follow your favourite reporters.</p>
  </div>
</section>

<footer>ARY News &middot; Semester project</footer>
</div>`
  )
), "landing");

// src/mail.js
var MAX_PER_SEND = 50;
var DAILY_CAP = 90;
var AUDIENCES = {
  one: "One person",
  journalists: "All journalists",
  editors: "All editors",
  managers: "Managers and admins",
  staff: "All staff (journalists and up)"
};
var ROLE_SETS = {
  journalists: ["journalist"],
  editors: ["editor"],
  managers: ["manager", "admin"],
  staff: ["journalist", "editor", "manager", "admin"]
};
var MSG2 = {
  bad: "Add a subject and a message.",
  nouser: "No active user has that email address.",
  none: "There are no active users in that group.",
  big: `Too many recipients. The limit is ${MAX_PER_SEND} per send.`,
  cap: "The daily sending limit has been reached. Try again tomorrow.",
  dup: "That looks like a duplicate of a message you just sent.",
  fail: "The email service refused the message. Check the logs.",
  nokey: "RESEND_API_KEY is not set on this Worker."
};
var FORM_CSS = `<style>
.mailform{max-width:640px}
.mailform .field{margin-bottom:16px}
.mailform .field label{display:block;color:#9ca3af;font-size:.85rem;margin-bottom:6px}
.mailform input,.mailform select,.mailform textarea{width:100%}
.mailform textarea{font:inherit;font-size:1rem;background:#15151c;color:#fff;border:1px solid #33333f;border-radius:6px;padding:10px;line-height:1.6}
</style>`;
var fmt3 = /* @__PURE__ */ __name((t) => new Date(t * 1e3).toISOString().slice(0, 16).replace("T", " ") + " UTC", "fmt");
async function mailPage(env, url, me) {
  const m = url.searchParams.get("m");
  const n = Math.min(MAX_PER_SEND, Math.max(0, parseInt(url.searchParams.get("n") || "0", 10) || 0));
  const { results } = await env.DB.prepare(
    `SELECT l.at, l.audience, l.recipients, l.subject, l.status,
              COALESCE(NULLIF(u.display_name,''), NULLIF(u.name,''), l.sent_by) AS who
       FROM mail_log l LEFT JOIN users u ON u.email = l.sent_by
       ORDER BY l.id DESC LIMIT 25`
  ).all();
  const banner = m === "sent" ? `<p style="margin:0 0 16px"><span class="badge s-active">Sent to ${n} recipient${n === 1 ? "" : "s"}.</span></p>` : MSG2[m] ? `<p style="margin:0 0 16px"><span class="badge s-blocked">${esc(MSG2[m])}</span></p>` : "";
  const rows = results.map(
    (r) => `<tr><td class="dim">${fmt3(r.at)}</td><td>${esc(r.who)}</td><td>${esc(r.audience)}</td><td>${r.recipients}</td>
      <td dir="auto" style="white-space:normal">${esc(r.subject)}</td>
      <td>${r.status === "sent" ? `<span class="badge s-active">sent</span>` : r.status === "failed" ? `<span class="badge s-blocked">failed</span>` : `<span class="dim">unknown</span>`}</td></tr>`
  ).join("");
  return html(
    doc(
      "Console",
      `${FORM_CSS}<div class="wrap">${consoleTabs("mail")}<h2>Send email</h2>
<p class="dim" style="margin:6px 0 16px">Sent from ${esc(env.MAIL_FROM || "")}. Replies go to your own address (${esc(me.email)}).
Recipients must be active users, group sends are limited to ${MAX_PER_SEND} people, and the app stops at ${DAILY_CAP} emails per 24 hours.</p>
${banner}
<form class="mailform" method="post" action="/mail/send">
  <div class="field"><label>To</label><select name="audience">${Object.entries(AUDIENCES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
  <div class="field"><label>Email address (only for "One person")</label><input name="to" type="email" placeholder="name@example.com"></div>
  <div class="field"><label>Subject</label><input name="subject" maxlength="150" dir="auto" required></div>
  <div class="field"><label>Message</label><textarea name="body" rows="10" maxlength="5000" dir="auto" required></textarea></div>
  <button>Send</button>
</form>
<h2 style="margin-top:36px">Recent sends</h2>
<div class="tablewrap"><table><tr><th>When</th><th>By</th><th>To</th><th>Count</th><th>Subject</th><th>Status</th></tr>
${rows || `<tr><td colspan="6" class="dim">Nothing sent yet.</td></tr>`}</table></div></div>`
    )
  );
}
__name(mailPage, "mailPage");
async function mailSend(request, url, env, me) {
  if (!sameOrigin(request, url)) return notFound();
  const f = await request.formData();
  const back = /* @__PURE__ */ __name((m, n = 0) => redirect(`/mail?m=${m}${n ? `&n=${n}` : ""}`), "back");
  const audience = String(f.get("audience") || "");
  const subject = String(f.get("subject") || "").replace(/[\r\n]+/g, " ").trim().slice(0, 150);
  const body = String(f.get("body") || "").trim().slice(0, 5e3);
  if (!env.RESEND_API_KEY) return back("nokey");
  if (!subject || !body || !Object.hasOwn(AUDIENCES, audience)) return back("bad");
  let rows;
  let label = AUDIENCES[audience];
  if (audience === "one") {
    const to = String(f.get("to") || "").trim().toLowerCase();
    const u = await env.DB.prepare("SELECT email FROM users WHERE email = ? AND status = 'active'").bind(to).first();
    if (!u) return back("nouser");
    rows = [u];
    label = u.email;
  } else {
    const roles = ROLE_SETS[audience];
    rows = (await env.DB.prepare(`SELECT email FROM users WHERE status = 'active' AND role IN (${roles.map(() => "?").join(",")})`).bind(...roles).all()).results;
    if (!rows.length) return back("none");
  }
  if (rows.length > MAX_PER_SEND) return back("big");
  const used = (await env.DB.prepare("SELECT COALESCE(SUM(recipients), 0) AS n FROM mail_log WHERE status != 'failed' AND at > strftime('%s','now') - 86400").first()).n;
  if (used + rows.length > DAILY_CAP) return back("cap");
  const dup = await env.DB.prepare("SELECT 1 AS x FROM mail_log WHERE sent_by = ? AND subject = ? AND audience = ? AND at > strftime('%s','now') - 30").bind(me.email, subject, label).first();
  if (dup) return back("dup");
  const logged = await env.DB.prepare("INSERT INTO mail_log (sent_by, audience, recipients, subject, status) VALUES (?,?,?,?, 'sending')").bind(me.email, label, rows.length, subject).run();
  const logId = logged.meta.last_row_id;
  const sender = String(me.name || me.email).replace(/[\r\n]+/g, " ").slice(0, 80);
  const footer = `Sent by ${sender} via ARY News. Reply to this email to answer them directly.`;
  const text = `${body}

--
${footer}`;
  const htmlBody = `<div style="font-family:system-ui,sans-serif;line-height:1.6;color:#111">${esc(body).replace(/\r?\n/g, "<br>")}<hr style="border:none;border-top:1px solid #ddd;margin:24px 0"><p style="color:#666;font-size:13px">${esc(footer)}</p></div>`;
  let ok = false;
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(
        rows.map((r) => ({ from: env.MAIL_FROM, to: [r.email], reply_to: me.email, subject, text, html: htmlBody }))
      )
    });
    ok = res.ok;
    if (!ok) console.log("MAIL FAIL", res.status, await res.text());
  } catch (e) {
    console.log("MAIL ERROR", String(e));
  }
  await env.DB.prepare("UPDATE mail_log SET status = ? WHERE id = ?").bind(ok ? "sent" : "failed", logId).run();
  return ok ? back("sent", rows.length) : back("fail");
}
__name(mailSend, "mailSend");

// src/docs.js
var docsPage = /* @__PURE__ */ __name((links) => html(
  doc(
    "Docs | ARY News",
    `<div class="wrap"><h2>Docs</h2>
<p class="dim" style="margin-top:8px">Coming soon.</p>
<p style="margin-top:16px"><a href="${links.news}">Back to the news site</a></p></div>`
  )
), "docsPage");

// src/legal.js
var CONTACT = "ary.local.network@arynews.me";
var CSS4 = `<style>
.legal{max-width:720px;margin:0 auto;padding:32px 20px 80px}
.legal h1{font-size:2rem;letter-spacing:-.01em}
.legal h2{font-size:1.15rem;margin:28px 0 6px}
.legal p,.legal li{line-height:1.7;margin-top:8px}
.legal ul{padding-inline-start:1.3em}
</style>`;
var privacyPage = /* @__PURE__ */ __name(() => html(
  doc(
    "Privacy Policy | ARY News",
    `${CSS4}<div class="legal">
<h1>Privacy Policy</h1>
<p class="dim">Last updated: November 2026</p>
<p>ARY News is a student semester project: a small news publishing platform. This page explains what information it handles and why. If anything is unclear, write to <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<h2>What we collect</h2>
<ul>
<li><strong>Your Google account details.</strong> When you sign in with Google we receive your email address, your name, and confirmation that the address is verified. We store your email and name. We never see your Google password.</li>
<li><strong>Your role and status.</strong> Every account has a role (reader, journalist, editor, manager or admin), and staff can block accounts that break the rules.</li>
<li><strong>What you post.</strong> Comments appear with your name. If you report a comment, we store that you reported it. Other readers never see who reported.</li>
<li><strong>Messages to journalists.</strong> A message you send from a profile page is emailed to that journalist together with your name and email so they can reply. We keep a log of who wrote to whom and when, but not the message text.</li>
<li><strong>Emails from staff.</strong> When staff email users from the console, we keep the sender, date, subject and number of recipients.</li>
<li><strong>Reading statistics.</strong> When a story is opened we record which story, a random device ID, and how long the page stayed open. Page views are not linked to your account.</li>
<li><strong>Tracked share links.</strong> When someone opens a tracked share link we record the time, the device ID, a short code derived from the browser type, language and country, the device type, browser, operating system, country, the site the visitor came from, and the account email if the visitor was signed in. Link-preview bots are not counted. Only managers and admins can see this log.</li>
</ul>

<h2>Cookies</h2>
<ul>
<li><strong>session</strong> keeps you signed in for up to 7 days.</li>
<li><strong>vid</strong> is a random device ID, kept for one year, used to count readers and link clicks.</li>
<li><strong>theme</strong> remembers whether you chose light or dark mode, for one year.</li>
<li>A few short-lived cookies are used during sign-in and removed within minutes.</li>
</ul>
<p>We do not use advertising cookies or third-party trackers.</p>

<h2>Who else handles your data</h2>
<p>Google handles sign-in. Cloudflare hosts the site and stores its database, uploaded images and incoming email. Resend sends the emails described above. We do not store visitors' IP addresses in our database, although Cloudflare processes them to deliver the site.</p>

<h2>How we use it</h2>
<p>To run the site, show comments, moderate content, let readers and journalists get in touch, and understand which stories are read. We do not sell your data and we do not show ads.</p>

<h2>Keeping and deleting data</h2>
<p>We keep your account details and comments while your account exists. To have your account and comments deleted, email <a href="mailto:${CONTACT}">${CONTACT}</a>. Device IDs are anonymous and are only tied to a person when that person opens a tracked link while signed in.</p>

<h2>Children</h2>
<p>ARY News is not aimed at children under 13.</p>

<h2>Changes</h2>
<p>If this policy changes, the date at the top will change with it.</p>
</div>`
  )
), "privacyPage");
var termsPage = /* @__PURE__ */ __name(() => html(
  doc(
    "Terms of Service | ARY News",
    `${CSS4}<div class="legal">
<h1>Terms of Service</h1>
<p class="dim">Last updated: November 2026</p>
<p>ARY News is a student semester project. By using the site you agree to these terms.</p>

<h2>The service</h2>
<p>The site is provided as it is. It may change, break or go offline at any time, and nothing here is guaranteed.</p>

<h2>Accounts</h2>
<p>You sign in with Google. Staff roles are given by admins and managers. You are responsible for what happens under your account, and staff may block accounts that break these terms.</p>

<h2>Comments and messages</h2>
<p>You are responsible for what you post. Do not post anything unlawful, threatening, hateful, harassing or misleading, do not impersonate others, and do not spam. Staff may remove comments and block accounts. You keep ownership of your comments and allow ARY News to display them on the site.</p>

<h2>Stories</h2>
<p>Journalists are responsible for the stories they write. Editors may change a story before publishing it, and published stories carry the names of the author and the editor.</p>

<h2>Content and copying</h2>
<p>Stories belong to their authors and to ARY News. You may quote short passages with a link back to the story. Please do not republish whole stories without permission.</p>

<h2>Liability</h2>
<p>To the extent the law allows, ARY News and its creators are not liable for losses caused by using or being unable to use the site.</p>

<h2>Changes and contact</h2>
<p>We may update these terms, and the date above will change when we do. Questions go to <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
</div>`
  )
), "termsPage");

// src/seo.js
var X3 = /* @__PURE__ */ __name((s) => String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]), "X");
var send = /* @__PURE__ */ __name((body, type, age = 3600) => new Response(body, { headers: { "content-type": type, "cache-control": `public, max-age=${age}` } }), "send");
var SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b0b0f"/><path d="M32 12 L50 52 H40 L32 33 L24 52 H14 Z" fill="#e11d2e"/></svg>`;
var favicon = /* @__PURE__ */ __name(() => send(SVG, "image/svg+xml", 86400), "favicon");
function robots(host, base, links) {
  const closed = host === `console.${base}` || host === `studio.${base}`;
  const body = closed ? "User-agent: *\nDisallow: /\n" : "User-agent: *\nAllow: /\nDisallow: /s/\nDisallow: /search\nDisallow: /login\n" + (host === `news.${base}` ? `
Sitemap: ${links.news}/sitemap.xml
` : "");
  return send(body, "text/plain;charset=UTF-8");
}
__name(robots, "robots");
async function sitemap(env, links) {
  const [a, c, u] = await env.DB.batch([
    env.DB.prepare(
      "SELECT slug, updated_at, published_at FROM articles WHERE status = 'published' ORDER BY published_at DESC LIMIT 5000"
    ),
    env.DB.prepare("SELECT slug FROM categories ORDER BY position"),
    env.DB.prepare("SELECT handle FROM users WHERE handle IS NOT NULL AND status = 'active' AND role != 'viewer'")
  ]);
  const iso = /* @__PURE__ */ __name((t) => new Date(t * 1e3).toISOString(), "iso");
  const entry = /* @__PURE__ */ __name((loc, lastmod) => `<url><loc>${X3(loc)}</loc>${lastmod ? `<lastmod>${iso(lastmod)}</lastmod>` : ""}</url>`, "entry");
  const body = [
    entry(`${links.news}/`, a.results[0] && (a.results[0].updated_at || a.results[0].published_at)),
    ...c.results.map((r) => entry(`${links.news}/section/${r.slug}`)),
    ...u.results.map((r) => entry(`${links.news}/by/${r.handle}`)),
    ...a.results.map((r) => entry(`${links.news}/a/${r.slug}`, r.updated_at || r.published_at)),
    entry(`${links.news}/privacy`),
    entry(`${links.news}/terms`)
  ].join("");
  return send(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`,
    "application/xml;charset=UTF-8",
    600
  );
}
__name(sitemap, "sitemap");
async function rss(env, links) {
  const { results } = await env.DB.prepare(
    `SELECT a.slug, a.title, a.summary, a.published_at, c.name AS cat
       FROM articles a LEFT JOIN categories c ON c.id = a.category_id
       WHERE a.status = 'published' ORDER BY a.published_at DESC LIMIT 30`
  ).all();
  const items = results.map((r) => {
    const link = `${links.news}/a/${r.slug}`;
    return `<item><title>${X3(r.title)}</title><link>${X3(link)}</link><guid isPermaLink="true">${X3(link)}</guid><pubDate>${new Date(r.published_at * 1e3).toUTCString()}</pubDate>` + (r.cat ? `<category>${X3(r.cat)}</category>` : "") + (r.summary ? `<description>${X3(r.summary)}</description>` : "") + `</item>`;
  }).join("");
  const built = (results[0] ? new Date(results[0].published_at * 1e3) : /* @__PURE__ */ new Date()).toUTCString();
  return send(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>ARY News</title><link>${links.news}/</link><description>Latest stories from ARY News</description><language>en</language><lastBuildDate>${built}</lastBuildDate><atom:link href="${links.news}/rss.xml" rel="self" type="application/rss+xml"/>${items}</channel></rss>`,
    "application/rss+xml;charset=UTF-8",
    300
  );
}
__name(rss, "rss");

// src/index.js
var PAGE = 50;
var json2 = /* @__PURE__ */ __name((obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store" }
}), "json");
async function consoleRoute(request, url, env, me) {
  const path = url.pathname;
  if (request.method === "GET") {
    if (path === "/stats") return statsPage(env);
    if (path === "/links") return linksPage(env);
    if (path === "/sections") return sectionsPage(env);
    if (path === "/mail") return mailPage(env, url, me);
    const lm = path.match(/^\/links\/(\d+)$/);
    if (lm) return linkPage(env, Number(lm[1]));
  }
  if (path.startsWith("/sections/") && request.method === "POST") return sectionsAction(request, url, env);
  if (path === "/mail/send" && request.method === "POST") return mailSend(request, url, env, me);
  if (path === "/adduser" && request.method === "POST") {
    if (!sameOrigin(request, url)) return notFound();
    const form = await request.formData();
    const email = String(form.get("email") || "").trim().toLowerCase();
    const role = String(form.get("role") || "");
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && assignable(me).includes(role)) {
      await env.DB.prepare("INSERT OR IGNORE INTO users (email, role) VALUES (?, ?)").bind(email, role).run();
    }
    return redirect("/");
  }
  if (path === "/" && request.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const role = ROLES.includes(url.searchParams.get("role")) ? url.searchParams.get("role") : "";
    const sp = url.searchParams.get("status");
    const status = ["active", "blocked"].includes(sp) ? sp : "";
    const page = Math.max(0, parseInt(url.searchParams.get("page") || "0", 10) || 0);
    const where = [];
    const args = [];
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
      where.push("(email LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\')");
      args.push(like, like);
    }
    if (role) {
      where.push("role = ?");
      args.push(role);
    }
    if (status) {
      where.push("status = ?");
      args.push(status);
    }
    const [list, counts] = await env.DB.batch([
      env.DB.prepare(
        `SELECT email, name, role, status, last_login FROM users
           ${where.length ? "WHERE " + where.join(" AND ") : ""}
           ORDER BY COALESCE(last_login, 0) DESC, created_at DESC LIMIT ? OFFSET ?`
      ).bind(...args, PAGE + 1, page * PAGE),
      env.DB.prepare("SELECT role, status, COUNT(*) AS n FROM users GROUP BY role, status")
    ]);
    const byRole = {};
    let total = 0, blocked = 0;
    for (const c of counts.results) {
      byRole[c.role] = (byRole[c.role] || 0) + c.n;
      total += c.n;
      if (c.status === "blocked") blocked += c.n;
    }
    return html(
      consoleView(me, {
        users: list.results.slice(0, PAGE),
        hasNext: list.results.length > PAGE,
        q,
        role,
        status,
        page,
        byRole,
        total,
        blocked
      })
    );
  }
  if ((path === "/role" || path === "/status") && request.method === "POST") {
    if (!sameOrigin(request, url)) return notFound();
    const wantsJson = (request.headers.get("accept") || "").includes("application/json");
    const form = await request.formData();
    const email = String(form.get("email") || "").toLowerCase();
    const back = String(form.get("back") || "");
    const target = await env.DB.prepare("SELECT email, role, status FROM users WHERE email = ?").bind(email).first();
    let ok = false;
    let msg = "Not allowed";
    if (target) {
      if (path === "/role") {
        const role = String(form.get("role") || "");
        if (ROLES.includes(role) && canManage(me, target, role)) {
          await env.DB.prepare("UPDATE users SET role = ? WHERE email = ?").bind(role, email).run();
          target.role = role;
          ok = true;
          msg = `${email} is now ${role}`;
        }
      } else {
        const status = String(form.get("status") || "");
        if (["active", "blocked"].includes(status) && canManage(me, target)) {
          await env.DB.prepare("UPDATE users SET status = ? WHERE email = ?").bind(status, email).run();
          target.status = status;
          ok = true;
          msg = `${email} ${status === "blocked" ? "blocked" : "unblocked"}`;
        }
      }
    }
    if (wantsJson) return json2({ ok, msg, role: target?.role, status: target?.status }, ok ? 200 : 403);
    return redirect("/" + (back.startsWith("?") ? back : ""));
  }
  return redirect("/");
}
__name(consoleRoute, "consoleRoute");
async function cachedNews(url, env, ctx, links) {
  const n = Math.max(0, parseInt(url.searchParams.get("page") || "0", 10) || 0);
  const nurl = new URL(url);
  nurl.search = n ? `?page=${n}` : "";
  const key = new Request(nurl.toString());
  const cache = caches.default;
  let res = await cache.match(key);
  if (!res) {
    res = await chrome(await newsRoute(nurl, env, null, links), null, links, "news");
    if (res.status === 200) {
      const copy = new Response(res.clone().body, res);
      copy.headers.set("cache-control", "public, s-maxage=60");
      ctx.waitUntil(cache.put(key, copy));
    }
  }
  const out = new Response(res.body, res);
  out.headers.set("cache-control", "no-store");
  return out;
}
__name(cachedNews, "cachedNews");
var worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const base = env.BASE_DOMAIN;
    const host = url.hostname;
    const links = {
      news: `https://news.${base}`,
      console: `https://console.${base}`,
      studio: `https://studio.${base}`,
      docs: `https://docs.${base}`
    };
    if (host === base || host === `www.${base}`) {
      return Response.redirect(`${links.news}${url.pathname}${url.search}`, 302);
    }
    if (request.method === "GET") {
      if (url.pathname === "/favicon.svg" || url.pathname === "/favicon.ico") return favicon();
      if (url.pathname === "/robots.txt") return robots(host, base, links);
    }
    if (host === `home.${base}`) {
      if (url.pathname === "/") return landing(links);
      if (/^\/[\w-]+\.mp4$/.test(url.pathname)) return env.ASSETS.fetch(request);
      return Response.redirect(`https://home.${base}/`, 302);
    }
    if (url.pathname === "/_/app.js") {
      return new Response(APP_JS, {
        headers: { "content-type": "text/javascript;charset=UTF-8", "cache-control": "public, max-age=300" }
      });
    }
    if (url.pathname === "/_/studio.js") {
      return new Response(STUDIO_JS, {
        headers: { "content-type": "text/javascript;charset=UTF-8", "cache-control": "public, max-age=300" }
      });
    }
    if (request.method === "GET" && url.pathname.startsWith("/m/")) return serveMedia(url.pathname, env);
    if (request.method === "POST" && url.pathname === "/_/v") return recordView(request, url, env);
    if (request.method === "POST" && url.pathname === "/_/t") return recordTime(request, url, env);
    if (url.pathname === "/login" && request.method === "GET") return login(url, env);
    if (url.pathname === "/auth/callback" && request.method === "GET") return callback(request, url, env);
    if (url.pathname === "/logout" && request.method === "POST" && sameOrigin(request, url)) return logout(env);
    if (host === `news.${base}` && request.method === "GET") {
      if (url.pathname === "/sitemap.xml") return sitemap(env, links);
      if (url.pathname === "/rss.xml") return rss(env, links);
    }
    if (host === `news.${base}` && request.method === "GET" && !getCookie(request, "session") && (url.pathname === "/" || /^\/a\/[a-z0-9-]{1,80}$/.test(url.pathname) || /^\/section\/[a-z0-9-]{1,60}$/.test(url.pathname))) {
      return cachedNews(url, env, ctx, links);
    }
    const user = await readUser(request, env);
    if (host === `news.${base}` && request.method === "GET" && url.pathname.startsWith("/s/")) {
      return trackedLink(request, url, env, user, ctx);
    }
    if (host === `docs.${base}`) {
      if (url.pathname === "/" && request.method === "GET") return chrome(docsPage(links), user, links, "docs");
      return notFound();
    }
    if (host === `console.${base}`) {
      if (!user) return redirect("/login");
      if (!atLeast(user, "manager")) return notFound();
      return chrome(await consoleRoute(request, url, env, user), user, links, "console");
    }
    if (host === `studio.${base}`) {
      if (!user) return redirect("/login");
      if (!atLeast(user, "journalist")) return notFound();
      return chrome(await studioRoute(request, url, env, user, links.news), user, links, "studio");
    }
    if (request.method === "POST") {
      if (/^\/by\/[a-z0-9_]{3,30}\/contact$/.test(url.pathname)) return contactRoute(request, url, env, user);
      return commentRoute(request, url, env, user);
    }
    if (request.method === "GET" && url.pathname === "/privacy") return chrome(privacyPage(), user, links, "news");
    if (request.method === "GET" && url.pathname === "/terms") return chrome(termsPage(), user, links, "news");
    return chrome(await newsRoute(url, env, user, links), user, links, "news");
  }
};
var index_default = {
  async fetch(request, env, ctx) {
    return applyTheme(await worker.fetch(request, env, ctx), request, env);
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
