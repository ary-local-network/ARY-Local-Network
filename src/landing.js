import { html } from "./util.js";
import { doc } from "./pages.js";

const CSS = `
.lp{max-width:1040px;margin:0 auto;padding:0 20px}
.lp header{display:flex;justify-content:space-between;align-items:center;padding:20px 0}
.lp .logo{font-weight:700;font-size:1.3rem;color:#fff;text-decoration:none;letter-spacing:-.02em}
.lp header a.s{font-size:.9rem;color:#9ca3af;text-decoration:none}
.lp section{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center;padding:56px 0}
.lp section.alt{border-top:1px solid #20202a}
.lp h1{font-size:clamp(2rem,5vw,3.2rem);line-height:1.1;letter-spacing:-.02em}
.lp h2{font-size:clamp(1.5rem,3.5vw,2.1rem);line-height:1.2;letter-spacing:-.01em}
.lp p.lead{margin-top:16px;font-size:1.1rem;line-height:1.6;color:#d1d5db}
.lp .cta{display:flex;gap:12px;margin-top:28px;flex-wrap:wrap}
.lp .btn{display:inline-block;padding:11px 22px;border-radius:8px;text-decoration:none;font-size:.95rem;border:1px solid #33333f;color:#fff}
.lp .btn.main{background:#e11d2e;border-color:#e11d2e}
.lp video{width:100%;height:auto;display:block;mix-blend-mode:screen}
.lp ul{list-style:none;margin-top:20px;padding:0}
.lp li{padding:14px 0;border-bottom:1px solid #20202a;line-height:1.5;color:#d1d5db}
.lp li strong{display:block;color:#fff;margin-bottom:2px}
.lp footer{padding:28px 0 40px;border-top:1px solid #20202a;color:#9ca3af;font-size:.85rem}
@media(max-width:760px){.lp section{grid-template-columns:1fr;gap:24px;padding:36px 0}.lp section.alt .media{order:-1}}
`;

export const landing = (links) =>
  html(
    doc(
      "ARY News | A newsroom platform",
      `<style>${CSS}</style><div class="lp">
<header><a class="logo" href="/">ARY <span class="accent">News</span></a>
  <a class="s" href="${links.news}/login">Sign in</a></header>

<section>
  <div>
    <h1>A newsroom, built for the web.</h1>
    <p class="lead">ARY News is a semester project: a publishing platform where journalists write stories, editors review and publish them, and readers join the conversation.</p>
    <div class="cta">
      <a class="btn main" href="${links.news}">Read the news</a>
      <a class="btn" href="${links.news}/login">Sign in</a>
    </div>
  </div>
  <div class="media"><video src="/robot-hands.mp4" autoplay muted loop playsinline preload="auto" aria-hidden="true"></video></div>
</section>

<section class="alt">
  <div class="media"><video src="/reading-news.mp4" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video></div>
  <div>
    <h2>How it works</h2>
    <ul>
      <li><strong>Journalists draft</strong>Write stories with a cover image and photos, then submit them for review.</li>
      <li><strong>Editors publish</strong>Edit submitted drafts, credit themselves on the story, and publish.</li>
      <li><strong>Readers comment</strong>Sign in with Google to comment, follow a journalist, or send them a message.</li>
      <li><strong>Managers keep it running</strong>Assign roles, block accounts and see which stories get read.</li>
    </ul>
  </div>
</section>

<footer>ARY News &middot; Semester project</footer>
</div>`
    )
  );
