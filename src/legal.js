import { html } from "./util.js";
import { doc } from "./pages.js";

// Change this if your contact inbox is different.
const CONTACT = "ary.local.network@arynews.me";

const CSS = `<style>
.legal{max-width:720px;margin:0 auto;padding:32px 20px 80px}
.legal h1{font-size:2rem;letter-spacing:-.01em}
.legal h2{font-size:1.15rem;margin:28px 0 6px}
.legal p,.legal li{line-height:1.7;margin-top:8px}
.legal ul{padding-inline-start:1.3em}
</style>`;

export const privacyPage = () =>
  html(
    doc(
      "Privacy Policy | ARY News",
      `${CSS}<div class="legal">
<h1>Privacy Policy</h1>
<p class="dim">Last updated: November 2026</p>
<p>ARY News is a student semester project: a small news publishing platform. This page explains what information it handles and why. If anything is unclear, write to <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<h2>What we collect</h2>
<ul>
<li><strong>Your Google account details.</strong> When you sign in with Google we receive your email address, your name, and confirmation that the address is verified. We store your email and name. We never see your Google password.</li>
<li><strong>Your role and status.</strong> Every account has a role (reader, journalist, editor, manager or admin), and staff can block accounts that break the rules.</li>
<li><strong>What you post.</strong> Comments appear with your name. If you report a comment, we store that you reported it. Other readers never see who reported.</li>
<li><strong>Messages to journalists.</strong> A message you send from a profile page is emailed to that journalist together with your name and email so they can reply. We keep a log of who wrote to whom and when, but not the message text.</li>
<li><strong>Emails from staff.</strong> When staff email users from the console, we keep the sender, date, subject and number of recipients.</li>
<li><strong>Reading statistics.</strong> When a story is opened we record which story, a random device ID, and how long the page stayed open. Page views are not linked to your account.</li>
<li><strong>Tracked share links.</strong> When someone opens a tracked share link we record the time, the device ID, a short code derived from the browser type, language and country, the device type, browser, operating system, country, the site the visitor came from, and the account email if the visitor was signed in. Link-preview bots are not counted. Only managers and admins can see this log.</li>
</ul>

<h2>Cookies</h2>
<ul>
<li><strong>session</strong> keeps you signed in for up to 7 days.</li>
<li><strong>vid</strong> is a random device ID, kept for one year, used to count readers and link clicks.</li>
<li><strong>theme</strong> remembers whether you chose light or dark mode, for one year.</li>
<li>A few short-lived cookies are used during sign-in and removed within minutes.</li>
</ul>
<p>We do not use advertising cookies or third-party trackers.</p>

<h2>Who else handles your data</h2>
<p>Google handles sign-in. Cloudflare hosts the site and stores its database, uploaded images and incoming email. Resend sends the emails described above. We do not store visitors' IP addresses in our database, although Cloudflare processes them to deliver the site.</p>

<h2>How we use it</h2>
<p>To run the site, show comments, moderate content, let readers and journalists get in touch, and understand which stories are read. We do not sell your data and we do not show ads.</p>

<h2>Keeping and deleting data</h2>
<p>We keep your account details and comments while your account exists. To have your account and comments deleted, email <a href="mailto:${CONTACT}">${CONTACT}</a>. Device IDs are anonymous and are only tied to a person when that person opens a tracked link while signed in.</p>

<h2>Children</h2>
<p>ARY News is not aimed at children under 13.</p>

<h2>Changes</h2>
<p>If this policy changes, the date at the top will change with it.</p>
</div>`
    )
  );

export const termsPage = () =>
  html(
    doc(
      "Terms of Service | ARY News",
      `${CSS}<div class="legal">
<h1>Terms of Service</h1>
<p class="dim">Last updated: November 2026</p>
<p>ARY News is a student semester project. By using the site you agree to these terms.</p>

<h2>The service</h2>
<p>The site is provided as it is. It may change, break or go offline at any time, and nothing here is guaranteed.</p>

<h2>Accounts</h2>
<p>You sign in with Google. Staff roles are given by admins and managers. You are responsible for what happens under your account, and staff may block accounts that break these terms.</p>

<h2>Comments and messages</h2>
<p>You are responsible for what you post. Do not post anything unlawful, threatening, hateful, harassing or misleading, do not impersonate others, and do not spam. Staff may remove comments and block accounts. You keep ownership of your comments and allow ARY News to display them on the site.</p>

<h2>Stories</h2>
<p>Journalists are responsible for the stories they write. Editors may change a story before publishing it, and published stories carry the names of the author and the editor.</p>

<h2>Content and copying</h2>
<p>Stories belong to their authors and to ARY News. You may quote short passages with a link back to the story. Please do not republish whole stories without permission.</p>

<h2>Liability</h2>
<p>To the extent the law allows, ARY News and its creators are not liable for losses caused by using or being unable to use the site.</p>

<h2>Changes and contact</h2>
<p>We may update these terms, and the date above will change when we do. Questions go to <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
</div>`
    )
  );
