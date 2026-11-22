import { getCookie } from "./util.js";

export const THEME_CSS = `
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

// Adds data-theme="light" to the page when the visitor's cookie says so.
// Skips the landing host. Runs on every response, including cached ones.
export async function applyTheme(res, request, env) {
  if (new URL(request.url).hostname === `home.${env.BASE_DOMAIN}`) return res;
  if (getCookie(request, "theme") !== "light") return res;
  if (!(res.headers.get("content-type") || "").includes("text/html")) return res;
  const body = (await res.text()).replace('<html lang="en">', '<html lang="en" data-theme="light">');
  return new Response(body, res);
}
