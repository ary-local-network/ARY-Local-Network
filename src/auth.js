import { enc, b64u, b64uToBytes, hmacKey, getCookie, cookie, redirect } from "./util.js";

const TTL = 60 * 60 * 24 * 7;
const SUBS = ["news", "console", "studio"];
const cd = (env) => `.${env.BASE_DOMAIN}`;
const dec = new TextDecoder();

async function signSession(payload, secret) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${b64u(sig)}`;
}

// Role and status are read from D1 on every request. Blocked users are treated as signed out.
export async function readUser(request, env) {
  const raw = getCookie(request, "session");
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify(
      "HMAC", await hmacKey(env.SESSION_SECRET), b64uToBytes(sig), enc.encode(body)
    );
    if (!ok) return null;
    const data = JSON.parse(dec.decode(b64uToBytes(body)));
    if (!data.exp || data.exp < Date.now() / 1000) return null;
    const u = await env.DB
      .prepare("SELECT email, name, role, status FROM users WHERE email = ?")
      .bind(String(data.email).toLowerCase())
      .first();
    return u && u.status === "active" ? u : null;
  } catch {
    return null;
  }
}

async function googleKeys(fresh) {
  const r = await fetch(
    "https://www.googleapis.com/oauth2/v3/certs",
    fresh ? {} : { cf: { cacheTtl: 3600, cacheEverything: true } }
  );
  if (!r.ok) throw new Error("jwks fetch failed");
  return (await r.json()).keys || [];
}

// Verifies the RS256 signature against Google's published keys, then checks expiry.
async function verifyIdToken(idToken) {
  const [h, p, s] = String(idToken || "").split(".");
  if (!h || !p || !s) throw new Error("malformed token");
  const header = JSON.parse(dec.decode(b64uToBytes(h)));
  if (header.alg !== "RS256") throw new Error("unexpected alg");

  let jwk = (await googleKeys(false)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("unknown key id");

  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uToBytes(s), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error("bad signature");

  const claims = JSON.parse(dec.decode(b64uToBytes(p)));
  if (!claims.exp || claims.exp < Date.now() / 1000 - 30) throw new Error("token expired");
  return claims;
}

// Can start from any host. Google always returns to news.<base>, so only one redirect URI is needed.
export function login(url, env) {
  const state = b64u(crypto.getRandomValues(new Uint8Array(24)));
  const nonce = b64u(crypto.getRandomValues(new Uint8Array(24)));
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `https://news.${env.BASE_DOMAIN}/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account",
  });
  return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, [
    cookie("oauth_state", state, 600, cd(env)),
    cookie("oauth_nonce", nonce, 600, cd(env)),
    cookie("oauth_next", url.hostname, 600, cd(env)),
  ]);
}

export async function callback(request, url, env) {
  const clears = [
    cookie("oauth_state", "", 0, cd(env)),
    cookie("oauth_nonce", "", 0, cd(env)),
    cookie("oauth_next", "", 0, cd(env)),
  ];
  const fail = (why, extra = "") => {
    console.log("AUTH FAIL:", why, extra);
    return redirect("/", clears);
  };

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
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return fail("token exchange", await tokenRes.text());

  let claims;
  try {
    const { id_token } = await tokenRes.json();
    claims = await verifyIdToken(id_token);
  } catch (e) {
    return fail("id_token verify", String((e && e.message) || e));
  }

  const email = String(claims.email || "").toLowerCase();
  const verified = claims.email_verified === true || claims.email_verified === "true";
  const issOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issOk) return fail("iss mismatch", claims.iss);
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return fail("aud mismatch", claims.aud);
  if (!claims.nonce || claims.nonce !== getCookie(request, "oauth_nonce")) return fail("nonce mismatch");
  if (!email || !verified) return fail("email missing/unverified", email);

  // New users become viewers. Existing users keep their role and status.
  await env.DB
    .prepare(
      `INSERT INTO users (email, name, role, last_login)
       VALUES (?, ?, 'viewer', strftime('%s','now'))
       ON CONFLICT(email) DO UPDATE SET name = excluded.name, last_login = excluded.last_login`
    )
    .bind(email, String(claims.name || ""))
    .run();

  const row = await env.DB.prepare("SELECT status FROM users WHERE email = ?").bind(email).first();
  if (!row || row.status !== "active") return fail("blocked user", email);

  const session = await signSession(
    { email, exp: Math.floor(Date.now() / 1000) + TTL },
    env.SESSION_SECRET
  );

  const nextHost = getCookie(request, "oauth_next");
  const allowed = SUBS.map((s) => `${s}.${env.BASE_DOMAIN}`);
  const dest = `https://${allowed.includes(nextHost) ? nextHost : allowed[0]}/`;
  return redirect(dest, [...clears, cookie("session", session, TTL, cd(env))]);
}

export const logout = (env) => redirect("/", [cookie("session", "", 0, cd(env))]);