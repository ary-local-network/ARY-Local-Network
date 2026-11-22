import { esc } from "./util.js";
import { ROLES, atLeast, canManage, assignable } from "./roles.js";

const CSS = `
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


export const doc = (title, inner, head = "") => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<title>${esc(title)}</title>${head}<style>${CSS}</style></head><body>${inner}</body></html>`;

export const brand = `<h1>ARY <span class="accent">News</span></h1>`;

export const consoleTabs = (active) => `<style>.tabs{display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap}.tabs a{padding:6px 14px;border-radius:8px;text-decoration:none;color:#9ca3af;font-size:.95rem}.tabs a.on{background:#1f1f29;color:#fff}</style><div class="tabs">${[
  ["users", "/", "Users"],
  ["stats", "/stats", "Stats"],
  ["links", "/links", "Share links"],
  ["sections", "/sections", "Sections"],
  ["mail", "/mail", "Mail"],
].map(([k, h, l]) => `<a href="${h}"${active === k ? ' class="on"' : ""}>${l}</a>`).join("")}</div>`;

export const news = (user, links) =>
  doc("ARY News | Coming Soon", `
<div class="center"><div>${brand}<p>Something new is coming soon.</p></div></div>
<div class="bar">${
  user
    ? `<span>${esc(user.email)} &middot; ${esc(user.role)}</span>
       ${atLeast(user, "journalist") ? `<a href="${links.studio}">Studio</a>` : ""}
       ${atLeast(user, "manager") ? `<a href="${links.console}">Console</a>` : ""}
       <form method="post" action="/logout"><button class="link">Sign out</button></form>`
    : `<a href="/login">Sign in</a>`
}</div>`);

export const studio = (user, newsUrl) =>
  doc("Studio", `<div class="center"><div><h1>Studio</h1>
<p>${esc(user.role)}: drafting and publishing tools coming next.</p>
<p><a href="${newsUrl}">Back to news</a></p></div></div>`);

// ---------- console ----------

export function consoleView(me, d) {
  const qs = (over = {}) => {
    const p = new URLSearchParams();
    const m = { q: d.q, role: d.role, status: d.status, page: d.page > 0 ? d.page : "", ...over };
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : "?";
  };
  const hid = (email) =>
    `<input type="hidden" name="email" value="${esc(email)}"><input type="hidden" name="back" value="${esc(qs())}">`;
  const fmt = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never");
  const chip = (label, count, over, on) =>
    `<a class="chip${on ? " on" : ""}" href="${esc(qs({ ...over, page: "" }))}">${label} ${count}</a>`;

  const roleChips =
    chip("All", d.total, { role: "" }, !d.role) +
    [...ROLES].reverse().map((r) => chip(r, d.byRole[r] || 0, { role: r }, d.role === r)).join("");
  const statusChips =
    chip("Any status", d.total, { status: "" }, !d.status) +
    chip("active", d.total - d.blocked, { status: "active" }, d.status === "active") +
    chip("blocked", d.blocked, { status: "blocked" }, d.status === "blocked");

  const rows = d.users
    .map((u) => {
      const self = u.email === me.email;
      const blocked = u.status === "blocked";
      let actions = `<span class="dim">${self ? "you" : "&mdash;"}</span>`;
      if (!self && canManage(me, u)) {
        actions = `<form method="post" action="/role" class="inl" data-ajax data-kind="role">${hid(u.email)}
          <select name="role">${assignable(me)
            .map((r) => `<option${r === u.role ? " selected" : ""}>${r}</option>`)
            .join("")}</select><button>Save</button></form>
          <form method="post" action="/status" class="inl" data-ajax data-kind="status">${hid(u.email)}
          <input type="hidden" name="status" value="${blocked ? "active" : "blocked"}">
          <button class="${blocked ? "" : "danger"}">${blocked ? "Unblock" : "Block"}</button></form>`;
      }
      return `<tr class="${blocked ? "blocked" : ""}">
        <td>${esc(u.email)}</td><td>${esc(u.name)}</td>
        <td><span class="badge r-${esc(u.role)}" data-k="role">${esc(u.role)}</span></td>
        <td><span class="badge s-${esc(u.status)}" data-k="status">${esc(u.status)}</span></td>
        <td class="dim">${fmt(u.last_login)}</td><td>${actions}</td></tr>`;
    })
    .join("");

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