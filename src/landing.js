import { html } from "./util.js";
import { doc } from "./pages.js";

const CSS = `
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

export const landing = (links) =>
  html(
    doc(
      "ARY News",
      `<style>${CSS}</style><div class="lp">
<header><a class="logo" href="/">ARY <span class="accent">News</span></a>
  <a class="s" href="${links.news}/login">Sign in</a></header>

<section>
  <div>
    <h1>The day's news, in one place.</h1>
    <p class="lead">Stories from our reporters, reviewed by our editors.</p>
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
  );
