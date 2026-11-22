import { html, redirect, notFound, sameOrigin, getCookie } from "./util.js";
import { readUser, login, callback, logout } from "./auth.js";
import { ROLES, atLeast, canManage, assignable } from "./roles.js";
import { consoleView } from "./pages.js";
import { newsRoute } from "./public.js";
import { studioRoute } from "./studio.js";
import { chrome, APP_JS } from "./chrome.js";
import { serveMedia, STUDIO_JS } from "./media.js";
import { commentRoute } from "./comments.js";
import { recordView, recordTime, trackedLink } from "./track.js";
import { contactRoute } from "./contact.js";
import { statsPage, linksPage, linkPage } from "./insights.js";
import { sectionsPage, sectionsAction } from "./sections.js";
import { landing } from "./landing.js";
import { applyTheme } from "./theme.js";
import { mailPage, mailSend } from "./mail.js";
import { docsPage } from "./docs.js";
import { privacyPage, termsPage } from "./legal.js";
import { sitemap, rss, robots, favicon } from "./seo.js";

const PAGE = 50;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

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
    if (role) { where.push("role = ?"); args.push(role); }
    if (status) { where.push("status = ?"); args.push(status); }

    // one round trip to D1 instead of two
    const [list, counts] = await env.DB.batch([
      env.DB
        .prepare(
          `SELECT email, name, role, status, last_login FROM users
           ${where.length ? "WHERE " + where.join(" AND ") : ""}
           ORDER BY COALESCE(last_login, 0) DESC, created_at DESC LIMIT ? OFFSET ?`
        )
        .bind(...args, PAGE + 1, page * PAGE),
      env.DB.prepare("SELECT role, status, COUNT(*) AS n FROM users GROUP BY role, status"),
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
        users: list.results.slice(0, PAGE), hasNext: list.results.length > PAGE,
        q, role, status, page, byRole, total, blocked,
      })
    );
  }

  if ((path === "/role" || path === "/status") && request.method === "POST") {
    if (!sameOrigin(request, url)) return notFound();
    const wantsJson = (request.headers.get("accept") || "").includes("application/json");
    const form = await request.formData();
    const email = String(form.get("email") || "").toLowerCase();
    const back = String(form.get("back") || "");
    const target = await env.DB
      .prepare("SELECT email, role, status FROM users WHERE email = ?").bind(email).first();

    let ok = false;
    let msg = "Not allowed";
    if (target) {
      if (path === "/role") {
        const role = String(form.get("role") || "");
        if (ROLES.includes(role) && canManage(me, target, role)) {
          await env.DB.prepare("UPDATE users SET role = ? WHERE email = ?").bind(role, email).run();
          target.role = role; ok = true; msg = `${email} is now ${role}`;
        }
      } else {
        const status = String(form.get("status") || "");
        if (["active", "blocked"].includes(status) && canManage(me, target)) {
          await env.DB.prepare("UPDATE users SET status = ? WHERE email = ?").bind(status, email).run();
          target.status = status; ok = true; msg = `${email} ${status === "blocked" ? "blocked" : "unblocked"}`;
        }
      }
    }
    if (wantsJson) return json({ ok, msg, role: target?.role, status: target?.status }, ok ? 200 : 403);
    return redirect("/" + (back.startsWith("?") ? back : ""));
  }

  return redirect("/");
}

// Anonymous news pages are cached at the edge for 60s. Browsers are told not to cache.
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

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const base = env.BASE_DOMAIN;
    const host = url.hostname;
    const links = {
      news: `https://news.${base}`,
      console: `https://console.${base}`,
      studio: `https://studio.${base}`,
      docs: `https://docs.${base}`,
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
        headers: { "content-type": "text/javascript;charset=UTF-8", "cache-control": "public, max-age=300" },
      });
    }
    if (url.pathname === "/_/studio.js") {
      return new Response(STUDIO_JS, {
        headers: { "content-type": "text/javascript;charset=UTF-8", "cache-control": "public, max-age=300" },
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

    if (
      host === `news.${base}` && request.method === "GET" && !getCookie(request, "session") &&
      (url.pathname === "/" ||
        /^\/a\/[a-z0-9-]{1,80}$/.test(url.pathname) ||
        /^\/section\/[a-z0-9-]{1,60}$/.test(url.pathname))
    ) {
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
  },
};

export default {
  async fetch(request, env, ctx) {
    return applyTheme(await worker.fetch(request, env, ctx), request, env);
  },
};