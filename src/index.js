import { html, redirect, notFound, sameOrigin } from "./util.js";
import { readUser, login, callback, logout } from "./auth.js";
import { ROLES, atLeast, canManage } from "./roles.js";
import { consoleView } from "./pages.js";
import { newsRoute } from "./public.js";
import { studioRoute } from "./studio.js";

const PAGE = 50;

async function consoleRoute(request, url, env, me) {
  const path = url.pathname;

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

    const { results } = await env.DB
      .prepare(
        `SELECT email, name, role, status, last_login FROM users
         ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY COALESCE(last_login, 0) DESC, created_at DESC LIMIT ? OFFSET ?`
      )
      .bind(...args, PAGE + 1, page * PAGE)
      .all();

    const counts = await env.DB
      .prepare("SELECT role, status, COUNT(*) AS n FROM users GROUP BY role, status")
      .all();
    const byRole = {};
    let total = 0, blocked = 0;
    for (const c of counts.results) {
      byRole[c.role] = (byRole[c.role] || 0) + c.n;
      total += c.n;
      if (c.status === "blocked") blocked += c.n;
    }

    return html(
      consoleView(me, { users: results.slice(0, PAGE), hasNext: results.length > PAGE, q, role, status, page, byRole, total, blocked })
    );
  }

  if ((path === "/role" || path === "/status") && request.method === "POST") {
    if (!sameOrigin(request, url)) return notFound();
    const form = await request.formData();
    const email = String(form.get("email") || "").toLowerCase();
    const back = String(form.get("back") || "");
    const target = await env.DB.prepare("SELECT email, role FROM users WHERE email = ?").bind(email).first();

    if (target) {
      if (path === "/role") {
        const role = String(form.get("role") || "");
        if (ROLES.includes(role) && canManage(me, target, role)) {
          await env.DB.prepare("UPDATE users SET role = ? WHERE email = ?").bind(role, email).run();
        }
      } else {
        const status = String(form.get("status") || "");
        if (["active", "blocked"].includes(status) && canManage(me, target)) {
          await env.DB.prepare("UPDATE users SET status = ? WHERE email = ?").bind(status, email).run();
        }
      }
    }
    return redirect("/" + (back.startsWith("?") ? back : ""));
  }

  return redirect("/");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = env.BASE_DOMAIN;
    const host = url.hostname;
    const links = {
      news: `https://news.${base}`,
      console: `https://console.${base}`,
      studio: `https://studio.${base}`,
    };

    if (host === base || host === `www.${base}`) {
      return Response.redirect(`${links.news}${url.pathname}${url.search}`, 302);
    }

    if (url.pathname === "/login" && request.method === "GET") return login(url, env);
    if (url.pathname === "/auth/callback" && request.method === "GET") return callback(request, url, env);
    if (url.pathname === "/logout" && request.method === "POST" && sameOrigin(request, url)) return logout(env);

    const user = await readUser(request, env);

    if (host === `console.${base}`) {
      if (!user) return redirect("/login");
      if (!atLeast(user, "manager")) return notFound();
      return consoleRoute(request, url, env, user);
    }

    if (host === `studio.${base}`) {
      if (!user) return redirect("/login");
      if (!atLeast(user, "journalist")) return notFound();
      return studioRoute(request, url, env, user, links.news);
    }

    return newsRoute(url, env, user, links);
  },
};