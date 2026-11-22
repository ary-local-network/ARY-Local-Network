import { html } from "./util.js";
import { doc } from "./pages.js";

// PLACEHOLDER for docs.arynews.me. Replace the markup, keep `export const docsPage`
// and the html(doc(...)) wrapper so the nav and theme toggle keep working.
export const docsPage = (links) =>
  html(
    doc(
      "Docs | ARY News",
      `<div class="wrap"><h2>Docs</h2>
<p class="dim" style="margin-top:8px">Coming soon.</p>
<p style="margin-top:16px"><a href="${links.news}">Back to the news site</a></p></div>`
    )
  );
