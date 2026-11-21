import { html } from "./util.js";
import { doc } from "./pages.js";

const CSS = `
.lp{max-width:1040px;margin:0 auto;padding:0 20px}
.lp header{display:flex;justify-content:space-between;align-items:center;padding:20px 0}
.lp .logo{font-weight:700;font-size:1.3rem;color:#fff;text-decoration:none;letter-spacing:-.02em}
.lp header a.s{font-size:.9rem;color:#9ca3af;text-decoration:none}
.lp .hero{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center;padding:56px 0}
.lp h1{font-size:clamp(2rem,5vw,3.2rem);line-height:1.1;letter-spacing:-.02em}
.lp p.lead{margin-top:16px;font-size:1.1rem;line-height:1.6;color:#d1d5db}
.lp .cta{margin-top:28px}
.lp .btn{display:inline-block;padding:11px 22px;border-radius:8px;text-decoration:none;font-size:.95rem;background:#e11d2e;border:1px solid #e11d2e;color:#fff}
.lp video{width:100%;height:auto;display:block;mix-blend-mode:screen}
.lp .band{padding:16px 0 56px;border-top:1px solid #20202a}
.lp .band video{max-height:360px;object-fit:cover}
.lp footer{padding:28px 0 40px;border-top:1px solid #20202a;color:#9ca3af;font-size:.85rem}
@media(max-width:760px){.lp .hero{grid-template-columns:1fr;gap:24px;padding:36px 0}.lp .band{padding-bottom:36px}}
`;

export const landing = (links) =>
  html(
    doc(
      "ARY News",
      `<style>${CSS}</style><div class="lp">
<header><a class="logo" href="/">ARY <span class="accent">News</span></a>
  <a class="s" href="${links.news}/login">Sign in</a></header>

<section class="hero">
  <div>
    <h1>The day's news, in one place.</h1>
    <p class="lead">Stories from our reporters, reviewed by our editors.</p>
    <div class="cta"><a class="btn" href="${links.news}">Read the news</a></div>
  </div>
  <div class="media"><video src="/robot-hands.mp4" autoplay muted loop playsinline preload="auto" aria-hidden="true"></video></div>
</section>

<section class="band">
  <video src="/reading-news.mp4" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video>
</section>

<footer>ARY News &middot; Semester project</footer>
</div>`
    )
  );