import { esc } from "./util.js";
import { atLeast } from "./roles.js";
import { THEME_CSS } from "./theme.js";

const CSS = `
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

export function navHtml(user, links, section) {
  const l = (key, href, label) => `<a class="l${section === key ? " on" : ""}" href="${href}">${label}</a>`;
  const items = [l("news", links.news, "News")];
  if (atLeast(user, "journalist")) items.push(l("studio", links.studio, "Studio"));
  if (atLeast(user, "manager")) items.push(l("console", links.console, "Console"));
  const right = user
    ? `<span class="me">${esc(user.email)} &middot; ${esc(user.role)}</span>
       <form method="post" action="/logout"><button class="link">Sign out</button></form>`
    : `<a class="l" href="/login">Sign in</a>`;
    const extra = section === "studio" ? `<script src="/_/studio.js" defer></script>` : "";
    return `<style>${CSS}${THEME_CSS}</style><nav class="nav"><a class="logo" href="${links.news}">ARY <span class="accent">News</span></a>${items.join("")}<span class="sp"></span><button type="button" class="theme" data-theme-toggle aria-label="Switch light or dark mode"></button>${right}</nav><script src="/_/app.js" defer></script>${extra}`;
}

// Inserts the nav into any 200 HTML response.
export async function chrome(res, user, links, section) {
  if (res.status !== 200 || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  const nav = navHtml(user, links, section);
  const body = (await res.text()).replace("<body>", () => "<body>" + nav);
  return new Response(body, res);
}

export const APP_JS = `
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
